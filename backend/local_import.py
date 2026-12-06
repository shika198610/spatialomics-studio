"""Loopback-only browser import, using the same validator as the CLI."""
import hmac
from pathlib import Path
from secrets import token_urlsafe
import shutil
from tempfile import TemporaryDirectory
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend.registry import AnalysisError, FACTS, SPECS, DESCRIPTORS, local_directory, register_local
from backend.task_status import current, tasks
from scripts.import_data import MAX_FILE, POLICIES, register_payload, retire

router = APIRouter(prefix="/api")
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
SECRET = token_urlsafe(32)
LOCK = Lock()
UPLOADS = {}
SESSION_SECONDS = 900


def fail(status, code, message):
    raise HTTPException(status, detail={"code":code,"message":message})


def guard(request, mutation=False):
    origin = request.headers.get("origin")
    try:
        normalized = urlsplit(origin or "")
    except ValueError:
        fail(403,"forbidden_origin","Invalid request origin.")
    local = request.client and request.client.host in LOCAL_HOSTS and request.url.hostname in LOCAL_HOSTS
    if not local or (origin is not None and (normalized.scheme not in {"http","https"} or normalized.hostname not in LOCAL_HOSTS)):
        fail(403,"local_only","Dataset management is limited to localhost.")
    if request.headers.get("sec-fetch-site") not in {None,"same-origin","none"}:
        fail(403,"forbidden_origin","Open dataset management from the local application.")
    if mutation and (not origin or not hmac.compare_digest(request.headers.get("x-studio-local-token",""),SECRET)):
        fail(403,"forbidden_origin","The local upload token was missing or invalid.")


class ModalityUpload(BaseModel):
    model_config = ConfigDict(extra="forbid",str_strip_whitespace=True)
    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9-]{0,23}$")
    type: str = Field(max_length=24)
    filename: str = Field(min_length=6,max_length=220)
    size: int = Field(gt=0,le=MAX_FILE)
    input_state: str = Field(max_length=80)
    mark: str | None = Field(default=None,max_length=12)
    position_ids: str | None = Field(default=None,max_length=160)
    coordinates: dict | None = None


class ImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid",str_strip_whitespace=True)
    name: str = Field(min_length=1,max_length=100)
    species: str = Field(min_length=1,max_length=100)
    tissue: str = Field(min_length=1,max_length=100)
    assay: str = Field(min_length=1,max_length=100)
    modalities: list[ModalityUpload] = Field(min_length=1,max_length=6)


class Upload:
    def __init__(self, root, manifest):
        folder = local_directory(root,manifest["id"]).parent
        folder.mkdir(parents=True,exist_ok=True)
        if shutil.disk_usage(folder).free < 2*sum(m["size"] for m in manifest["modalities"]) + 32*1024**2:
            fail(507,"upload_storage","The local data drive has insufficient space.")
        self.temp = TemporaryDirectory(prefix="browser-upload-",dir=folder)
        self.root,self.manifest = root,manifest
        self.files = [Path(self.temp.name)/f"upload-{index}.h5ad" for index in range(len(manifest["modalities"]))]
        self.received = set()
        self.busy = self.committed = False
        self.touched = monotonic()


def cleanup(key, upload):
    with LOCK:
        UPLOADS.pop(key,None)
    upload.temp.cleanup()


@router.get("/import-options")
def options(request: Request):
    guard(request)
    types = {kind:{"label":DESCRIPTORS["modality_types"][kind]["name"],
                   "states":[state for assay,state in POLICIES if assay==kind]}
             for kind,_ in POLICIES}
    return JSONResponse({"token":SECRET,"types":types,"limit_bytes":MAX_FILE,"limit_files":6},
                        headers={"Cache-Control":"no-store"})


@router.post("/local-imports",status_code=201)
async def create_import(request: Request):
    guard(request,True)
    body = bytearray()
    async for chunk in request.stream():
        if len(body)+len(chunk)>16*1024:
            fail(413,"upload_size","The import manifest exceeds 16 KiB.")
        body.extend(chunk)
    try:
        manifest = ImportRequest.model_validate_json(body).model_dump(exclude_none=True)
    except ValidationError:
        fail(422,"upload_manifest","Check the dataset fields and file declarations.")
    entries = manifest["modalities"]
    identifiers = {item["id"] for item in entries}
    if len(identifiers)!=len(entries) or identifiers & {"Spatial","Fusion"}:
        fail(422,"upload_manifest","Use distinct modality IDs. Spatial and Fusion are reserved.")
    for item in entries:
        if item["type"] not in {kind for kind,_ in POLICIES}:
            fail(422,"unsupported_modality","No adapter is available for the selected modality.")
        if (item["type"],item["input_state"]) not in POLICIES:
            fail(422,"unsupported_processing","Choose a supported source matrix state.")
        if not item["filename"].lower().endswith(".h5ad"):
            fail(422,"upload_type","Only standalone H5AD files are accepted.")
    if sum(item["size"] for item in entries)>MAX_FILE:
        fail(413,"upload_size","Files for one import must total at most 512 MiB.")
    key = uuid4().hex
    manifest["id"] = "local-" + key[:20]
    with LOCK:
        for stale in [k for k,v in UPLOADS.items() if not v.busy and not v.committed and monotonic()-v.touched>SESSION_SECONDS]:
            UPLOADS.pop(stale).temp.cleanup()
        if UPLOADS:
            fail(409,"upload_busy","Another local import is active. Finish or close it first.")
        try:
            UPLOADS[key] = Upload(request.app.state.raw_dir,manifest)
        except (ValueError,OSError):
            fail(422,"upload_storage","The local dataset storage directory is unavailable.")
    return {"id":key}


@router.put("/local-imports/{key}/files/{index}",status_code=204)
async def write_file(key: str, index: int, request: Request):
    guard(request,True)
    with LOCK:
        upload = UPLOADS.get(key)
        if not upload or upload.busy or upload.committed or not 0<=index<len(upload.files) or index in upload.received:
            fail(409,"upload_session","The upload session or file slot is unavailable.")
        upload.busy = True
    try:
        expected = upload.manifest["modalities"][index]["size"]
        if request.headers.get("content-type")!="application/octet-stream" or request.headers.get("content-length")!=str(expected):
            fail(422,"upload_size","The file length differs from the upload declaration.")
        size = 0
        with upload.files[index].open("xb") as output:
            async for chunk in request.stream():
                size += len(chunk)
                if size>expected:
                    fail(413,"upload_size","The file exceeds the declared length.")
                output.write(chunk)
        if size!=expected:
            fail(422,"upload_size","The file transfer was incomplete.")
    except BaseException:
        cleanup(key,upload)
        raise
    with LOCK:
        upload.received.add(index)
        upload.busy,upload.touched = False,monotonic()


def finish_import(key, upload, task):
    if not tasks.start(task):
        cleanup(key,upload)
        return
    token = current.set(task)
    error = None
    try:
        register_payload(upload.manifest,upload.files,upload.root)
        register_local(upload.root)
    except AnalysisError as failure:
        error = {"code":failure.code,"message":str(failure)}
    except (OSError,KeyError,ValueError,TypeError,IndexError):
        error = {"code":"upload_validation","message":"Check the H5AD structure, declared coordinates and input state."}
    except Exception:
        error = {"code":"server_error","message":"The local import failed."}
        raise
    finally:
        current.reset(token)
        cleanup(key,upload)
        tasks.finish(task,error=error,result=None if error else {"dataset":upload.manifest["id"]})


@router.post("/local-imports/{key}/commit",status_code=202)
def commit_import(key: str, request: Request, background: BackgroundTasks):
    guard(request,True)
    with LOCK:
        upload = UPLOADS.get(key)
        if not upload or upload.busy or upload.committed or len(upload.received)!=len(upload.files):
            fail(409,"upload_session","Complete all declared file uploads first.")
        task = tasks.create(key,"import",{"dataset":upload.manifest["name"]})
        if not task:
            fail(429,"task_unavailable","The local task queue is full.")
        upload.committed = True
    background.add_task(finish_import,key,upload,task)
    return {"task":key}


@router.delete("/local-imports/{key}",status_code=204)
def discard_import(key: str, request: Request):
    guard(request,True)
    with LOCK:
        upload = UPLOADS.get(key)
        if not upload or upload.committed or upload.busy:
            return
        UPLOADS.pop(key)
    upload.temp.cleanup()


@router.delete("/local-datasets/{dataset}",status_code=204)
def retire_dataset(dataset: str, request: Request):
    guard(request,True)
    if not SPECS.get(dataset,{}).get("local"):
        fail(404,"unknown_dataset","Only imported datasets can be retired.")
    try:
        retire(dataset,request.app.state.raw_dir)
    except (OSError,ValueError):
        fail(409,"retire_failed","The local dataset could not be archived.")
    SPECS.pop(dataset,None)
    FACTS.pop(dataset,None)
