"""Same-origin PUBLIC_DEMO API. The frozen scientific engine runs in one supervised process."""
import asyncio
from contextlib import asynccontextmanager, suppress
import json
import logging
import os
from pathlib import Path
import re
import site
import socket
import subprocess
import sys
from time import monotonic
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, Request as Upstream, build_opener

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from backend.registry import RAW, SPECS

COMPUTE = frozenset({"graph", "preprocess", "embedding", "clustering", "compare",
                     "feature", "feature-search", "features", "region"})
TOKEN = re.compile(r"[0-9a-f]{32}")
BODY_LIMIT = 512 * 1024
SAFE_ERRORS = {
    "source_missing": "This dataset's full source is temporarily unavailable.",
    "source_invalid": "The published source could not be verified.",
    "unknown_dataset": "Unknown dataset.",
    "unknown_modality": "This modality is not available for the dataset.",
    "task_unavailable": "The task identifier is unavailable. Please retry.",
    "invalid_weights": "Fusion requires valid, nonnegative modality weights.",
    "invalid_views": "Choose valid and distinct comparison views.",
    "position_mismatch": "The supplied positions do not match this dataset.",
}
LOG = logging.getLogger("uvicorn.error")


def error(status, code, message):
    headers = {"Cache-Control": "no-store"}
    if status in {429, 503}:
        headers["Retry-After"] = "3"
    return JSONResponse({"detail": {"code": code, "message": message}}, status, headers)


def setting(name, default, minimum, maximum):
    value = int(os.environ.get(name, default))
    if not minimum <= value <= maximum:
        raise ValueError(f"{name} must be between {minimum} and {maximum}.")
    return value


class Worker:
    def __init__(self):
        self.port = setting("STUDIO_WORKER_PORT", 8001, 1024, 65535)
        self.timeout = setting("STUDIO_COMPUTE_SECONDS", 120, 1, 180)
        self.queue_seconds = setting("STUDIO_QUEUE_SECONDS", 18, 1, 30)
        self.queue_max = setting("STUDIO_QUEUE_LENGTH", 2, 0, 8)
        self.process = None
        self.lock = asyncio.Lock()
        self.admitted = 0
        self.pending = {}
        self.active_ids = set()
        self.jobs = set()
        self.opener = build_opener(ProxyHandler({}))

    def call(self, method, path, body=None, task=None, timeout=3):
        headers = {"Content-Type": "application/json"} if body is not None else {}
        if task:
            headers["X-Studio-Task"] = task
        request = Upstream(f"http://127.0.0.1:{self.port}/api/{path}", data=body,
                           headers=headers, method=method)
        try:
            result = self.opener.open(request, timeout=timeout)
        except HTTPError as exc:
            result = exc
        with result:
            return result.status, result.read()

    def alive(self):
        return self.process is not None and self.process.poll() is None

    async def stop(self):
        if self.alive():
            # The frozen engine uses threads and one Uvicorn process; kill stops native computation too.
            self.process.kill()
            await asyncio.to_thread(self.process.wait, 5)
        self.process = None

    async def start(self):
        root = Path(os.environ.get("STUDIO_RAW_DIR", RAW)).resolve()
        if not root.is_dir() or (root / "local").exists() or (root / "local").is_symlink():
            raise RuntimeError("PUBLIC_DEMO requires a data directory dedicated to built-in sources.")
        with socket.socket() as listener:
            if os.name != "nt":
                listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            listener.bind(("127.0.0.1", self.port))
        env = os.environ | {"STUDIO_RAW_DIR": str(root), "NUMBA_NUM_THREADS": "2",
                            "OPENBLAS_NUM_THREADS": "2", "OMP_NUM_THREADS": "2", "MKL_NUM_THREADS": "2"}
        python = sys.executable
        if os.name == "nt" and sys.prefix != sys.base_prefix:
            # Bypass the Windows venv redirector so the PID we own is the compute process.
            python = str(Path(sys.base_prefix) / "python.exe")
            env.update(PYTHONPATH=os.pathsep.join(site.getsitepackages()), PYTHONNOUSERSITE="1")
        self.process = subprocess.Popen(
            [python, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1",
             "--port", str(self.port), "--no-access-log"],
            env=env,
        )
        for _ in range(80):
            if not self.alive():
                break
            with suppress(URLError, TimeoutError, ConnectionError):
                status, content = await asyncio.to_thread(self.call, "GET", "health")
                if status == 200 and b'"engine_revision"' in content:
                    # Give Uvicorn time to report a bind conflict before accepting readiness.
                    await asyncio.sleep(.1)
                    if self.alive():
                        return
            await asyncio.sleep(.25)
        await self.stop()
        raise RuntimeError("The private scientific worker failed its readiness check.")

    async def run(self, endpoint, body, task):
        queued = {"created": monotonic(), "cancelled": False}
        if task:
            self.pending[task] = queued
        try:
            try:
                await asyncio.wait_for(self.lock.acquire(), self.queue_seconds)
            except TimeoutError:
                return error(429, "server_busy", "The waiting time limit was reached. Please retry.")
            try:
                if queued["cancelled"]:
                    return error(409, "task_cancelled", "The queued calculation was cancelled.")
                if task:
                    self.pending.pop(task, None)
                if not self.alive():
                    await self.start()
                try:
                    status, content = await asyncio.wait_for(
                        asyncio.to_thread(self.call, "POST", endpoint, body, task, self.timeout + 2),
                        self.timeout,
                    )
                except TimeoutError:
                    LOG.warning("Scientific worker stopped after %ss (endpoint %s)", self.timeout, endpoint)
                    await self.stop()
                    try:
                        await self.start()
                    except (OSError, RuntimeError):
                        LOG.exception("Scientific worker restart failed")
                    return error(504, "compute_timeout", "The calculation exceeded the server time limit. Try a smaller task.")
                return scientific_response(status, content)
            except (URLError, OSError, RuntimeError):
                LOG.exception("Scientific worker unavailable")
                await self.stop()
                return error(503, "server_unavailable", "Scientific service is temporarily unavailable. Please retry.")
            finally:
                self.lock.release()
        finally:
            if task:
                self.pending.pop(task, None)
                self.active_ids.discard(task)
            self.admitted -= 1


def scientific_response(status, content):
    if status == 200:
        return Response(content, media_type="application/json", headers={"Cache-Control": "no-store"})
    if status == 204:
        return Response(status_code=204, headers={"Cache-Control": "no-store"})
    if status >= 500 and status != 503:
        return error(500, "server_error", "The calculation could not be completed.")
    with suppress(ValueError, UnicodeError):
        detail = json.loads(content).get("detail")
        if isinstance(detail, dict) and detail.get("code") in SAFE_ERRORS:
            return error(status, detail["code"], SAFE_ERRORS[detail["code"]])
    return error(status, "invalid_parameters", "Check the dataset and the supported parameter ranges.")


@asynccontextmanager
async def lifespan(app):
    worker = Worker()
    try:
        await worker.start()
        app.state.worker = worker
        yield
    finally:
        for job in worker.jobs.copy():
            job.cancel()
        await asyncio.gather(*worker.jobs.copy(), return_exceptions=True)
        await worker.stop()


app = FastAPI(title="SpatialOmics Studio public API", lifespan=lifespan,
              docs_url=None, redoc_url=None, openapi_url=None)


@app.api_route("/api/{endpoint:path}", methods=["GET", "POST", "DELETE"])
async def dispatch(endpoint: str, request: Request):
    worker = request.app.state.worker
    method = request.method
    origin = request.headers.get("origin")
    host = request.headers.get("host")
    if (origin and origin not in {f"http://{host}", f"https://{host}"}
            or request.headers.get("sec-fetch-site") == "cross-site"):
        return error(403, "invalid_origin", "Use the same origin as the Studio page.")

    if endpoint == "capabilities" and method == "GET":
        return JSONResponse({"mode": "PUBLIC_DEMO", "local_import": False, "spectral": False},
                            headers={"Cache-Control": "no-store"})
    if endpoint.startswith(("local-import", "local-dataset")):
        return error(403, "public_read_only", "Local data import and removal require the full local edition.")

    dataset_match = re.fullmatch(r"datasets/([a-z0-9-]+)/metadata", endpoint)
    task_match = re.fullmatch(r"tasks/([0-9a-f]{32})", endpoint)
    if task_match:
        task = task_match[1]
        if method == "DELETE":
            queued = worker.pending.get(task)
            if queued:
                queued["cancelled"] = True
            return JSONResponse({"cancelled": queued is not None}, headers={"Cache-Control": "no-store"})
        if method == "GET":
            queued = worker.pending.get(task)
            if queued:
                return JSONResponse({"status": "queued", "stage": "queued", "completed": 0,
                                     "elapsed_ms": round((monotonic() - queued["created"]) * 1000)},
                                    headers={"Cache-Control": "no-store"})
            if worker.alive():
                with suppress(URLError, OSError):
                    status, data = await asyncio.to_thread(worker.call, "GET", endpoint)
                    if status == 200:
                        state = json.loads(data)
                        fields = ("status", "stage", "completed", "total", "items", "elapsed_ms")
                        return JSONResponse({key: state[key] for key in fields},
                                            headers={"Cache-Control": "no-store"})
            return Response(status_code=204, headers={"Cache-Control": "no-store"})

    if method == "GET" and (endpoint in {"health", "datasets"} or dataset_match):
        if dataset_match and dataset_match[1] not in SPECS:
            return error(404, "unknown_dataset", SAFE_ERRORS["unknown_dataset"])
        if worker.alive():
            with suppress(URLError, OSError):
                status, content = await asyncio.to_thread(worker.call, "GET", endpoint)
                return scientific_response(status, content)
        return error(503, "server_unavailable", "Scientific service is temporarily unavailable. Please retry.")

    if method != "POST" or endpoint not in COMPUTE:
        return error(404, "unknown_endpoint", "This endpoint is unavailable.")
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        return error(415, "invalid_media_type", "Send an application/json request.")
    size = request.headers.get("content-length", "0")
    if not size.isascii() or not size.isdigit() or len(size) > 10:
        return error(400, "invalid_parameters", "Send a valid content length.")
    if int(size) > BODY_LIMIT:
        return error(413, "request_too_large", "The request exceeds 512 KiB.")
    if worker.admitted >= 1 + worker.queue_max:
        return error(429, "server_busy", "The analysis queue is full. Please retry.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > BODY_LIMIT:
            return error(413, "request_too_large", "The request exceeds 512 KiB.")
        data.extend(chunk)
    try:
        body = json.loads(data)
    except (ValueError, RecursionError):
        return error(422, "invalid_parameters", "Send a valid JSON object.")
    if not isinstance(body, dict) or not isinstance(body.get("dataset"), str):
        return error(422, "invalid_parameters", "A dataset ID is required.")
    if body["dataset"] not in SPECS:
        return error(404, "unknown_dataset", SAFE_ERRORS["unknown_dataset"])
    if body.get("algorithm") == "spectral":
        return error(422, "algorithm_unavailable", "Spectral clustering is available in the full local edition.")
    task = request.headers.get("x-studio-task")
    if task is not None and (not TOKEN.fullmatch(task) or task in worker.active_ids):
        return error(429, "task_unavailable", SAFE_ERRORS["task_unavailable"])
    if worker.admitted >= 1 + worker.queue_max:
        return error(429, "server_busy", "The analysis queue is full. Please retry.")
    if task:
        worker.active_ids.add(task)
    worker.admitted += 1
    job = asyncio.create_task(worker.run(endpoint, bytes(data), task))
    worker.jobs.add(job)
    job.add_done_callback(worker.jobs.discard)
    return await asyncio.shield(job)
