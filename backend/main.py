"""Local FastAPI service. Run from the project root."""
from functools import lru_cache
import hashlib
import json
from importlib.metadata import version
from itertools import combinations
import os
from pathlib import Path
from threading import Lock
from time import perf_counter
from typing import Literal
from types import SimpleNamespace

os.environ.setdefault("NUMBA_NUM_THREADS", "2")

import numpy as np
from fastapi import FastAPI, Header, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sklearn.metrics import adjusted_rand_score, normalized_mutual_info_score
from threadpoolctl import threadpool_limits

from backend import analysis, interpret
from backend.adapters import adapter_for
from backend.datasets import browse_path, load_modality, metadata, modality_spec, positions, source_key
from backend.registry import AnalysisError, FACTS, RAW, SPECS, local_directory, modalities, register_local
from backend.task_status import TOKEN, current, stage, step_done, steps, tasks
from backend.local_import import guard, router as local_router
from backend.preview import generate_preview, preview_metadata

app = FastAPI(title="SpatialOmics Studio", version="0.5.1")
app.state.raw_dir = Path(os.environ.get("STUDIO_RAW_DIR", RAW)).resolve()
register_local(app.state.raw_dir)
app.include_router(local_router)
COMPUTE = Lock()
SOURCE_DIR = Path(__file__).parent
ENGINE_REVISION = hashlib.sha256(b"".join((SOURCE_DIR / name).read_bytes()
    for name in ("registry.py", "datasets.py", "adapters.py", "analysis.py", "interpret.py", "main.py"))).hexdigest()
SOFTWARE = {name: version(name) for name in ("numpy", "scipy", "scikit-learn", "umap-learn", "h5py", "numba")}


class DatasetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)
    dataset: str = Field(min_length=1, max_length=32)


class WeightedRequest(DatasetRequest):
    weights: dict[str, float] | None = None


class GraphRequest(WeightedRequest):
    modality: str = Field(default="Spatial", min_length=1, max_length=48)
    k: int = Field(default=6, ge=3, le=30)


class ModelRequest(WeightedRequest):
    modality: str | None = Field(default=None, min_length=1, max_length=48)
    seed: int = Field(default=42, ge=0, le=2_147_483_647)


class ClusterParameters(WeightedRequest):
    algorithm: Literal["kmeans", "spectral"] = "kmeans"
    clusters: int = Field(default=6, ge=2, le=15)
    seed: int = Field(default=42, ge=0, le=2_147_483_647)
    k: int = Field(default=6, ge=3, le=30)


class CompareRequest(ClusterParameters):
    views: list[str] | None = Field(default=None, min_length=1)


class ClusterRequest(ClusterParameters):
    modality: str | None = Field(default=None, min_length=1, max_length=48)


class SourceFeature(DatasetRequest):
    modality: str = Field(min_length=1,max_length=48)
    column: int = Field(ge=0,lt=300_000)


class FeatureSearch(DatasetRequest):
    modality: str = Field(min_length=1, max_length=48)
    query: str = Field(default="", max_length=120)
    offset: int = Field(default=0, ge=0)


class SummaryRequest(DatasetRequest):
    modality: str = Field(min_length=1,max_length=48)
    limit: Literal[10,20,50] = 20
    query: str = Field(default="",max_length=120)


class PartitionSummary(SummaryRequest):
    labels: list[int] = Field(min_length=1,max_length=15_000)
    position_ids: list[str] = Field(min_length=1,max_length=15_000)
    groups: int = Field(ge=2,le=15)
    cluster: int = Field(ge=0,lt=15)


class RegionSummary(SummaryRequest):
    region: list[str] = Field(min_length=1,max_length=15_000)


def configuration(operation, request):
    available = tuple(modalities(request.dataset))
    result = request.model_dump()
    if operation == "preprocess":
        return result
    if operation in {"feature","feature-search","features","region"}:
        adapter_for(modality_spec(request.dataset,request.modality)["type"])
        return result

    if operation == "compare":
        views = request.views or [*available[:2], *(["Fusion"] if len(available) > 1 else [])]
        if len(set(views)) != len(views):
            raise AnalysisError("invalid_views", "Choose each comparison view only once.")
        result["views"] = views
    else:
        result["modality"] = request.modality or available[0]
        views = [result["modality"]]

    weights = ()
    if "Fusion" in views:
        weights = analysis.normalize_weights(available, request.weights)
        for modality, value in weights:
            if value > 0:
                adapter_for(modality_spec(request.dataset, modality)["type"])
    elif request.weights is not None:
        raise AnalysisError("invalid_weights", "Weights apply only when Fusion is selected.")
    for modality in views:
        if modality == "Spatial" and operation == "graph":
            continue
        if modality != "Fusion":
            adapter_for(modality_spec(request.dataset, modality)["type"])
    result["weights"] = dict(weights) if weights else None
    return result


def active_weights(config):
    if config.weights is None:
        return ()
    return tuple((m, config.weights[m]) for m in modalities(config.dataset))


def graph_payload(key, config):
    mod, weight = analysis.canonical_representation(config.modality, active_weights(config))
    result = analysis.graph(key, mod, weight, config.k)
    # Full directed neighbors and distances are transmitted. Limit only the
    # undirected display overlay, via evenly spaced rows in sorted edge order.
    edges = result.edges
    display_indices = np.linspace(0, len(edges)-1, min(2800, len(edges)), dtype=int)
    n, k = result.neighbors.shape
    representation = "source_coordinates" if mod == "Spatial" else "balanced_fusion" if mod == "Fusion" else (
        "balanced_" + analysis.prepare(key, mod).record["reduction"].lower())
    return {"neighbors": result.neighbors.tolist(), "distances": result.distances.tolist(),
            "display_edges": edges[display_indices].tolist(),
            "statistics": {"nodes": n, "directed_edges": n*k, "undirected_edges": len(edges),
                           "mean_undirected_degree": 2*len(edges)/n, "components": result.components,
                           "display_edges": len(display_indices), "metric": "euclidean"},
            "representation": representation}


def cluster_payload(key, modality, config):
    start = perf_counter()
    labels, notes, spectral = analysis.cluster(
        key, modality, active_weights(config) if modality == "Fusion" else (),
        config.algorithm, config.clusters, config.seed, config.k if config.algorithm == "spectral" else 0)
    return {"modality": modality, "labels": labels.tolist(), "sizes": np.bincount(labels).tolist(),
            "warnings": notes, "spectral": spectral, "n_init": analysis.N_INIT,
            "cluster_ms": round((perf_counter()-start)*1000, 2)}


def embedding_payload(key, config):
    start = perf_counter()
    modality, weight = analysis.canonical_representation(config.modality, active_weights(config))
    points = analysis.embed(key, modality, weight, config.seed)
    return {"embedding": points.tolist(), "embedding_ms": round((perf_counter()-start)*1000, 2),
            "umap": {"neighbors": analysis.UMAP_NEIGHBORS, "min_dist": analysis.UMAP_MIN_DIST,
                     "metric": "euclidean", "init": "random", "seed": config.seed}}


@lru_cache(maxsize=20)
def compute(operation, key, parameters):
    start = perf_counter()
    config = SimpleNamespace(**json.loads(parameters))
    tissue = positions(key)
    if operation == "feature-search":
        return interpret.search(key, config)
    if operation == "feature":
        result = interpret.detail(key, config, tissue)
    elif operation in {"features","region"}:
        result = interpret.summarize(key, config, tissue)
    elif operation == "preprocess":
        selected = tuple(modalities(config.dataset))
        steps(len(selected)+1)
        prepared = {}
        for modality in selected:
            stage("prepare",modality)
            prepared[modality] = analysis.prepare(key, modality).record
            step_done()
        stage("audit")
        result = {"modalities": prepared,
                  "audit": {m: load_modality(key, m).audit for m in modalities(config.dataset)}}
    elif operation == "graph":
        stage("graph")
        result = graph_payload(key, config)
    elif operation == "embedding":
        stage("embedding",config.modality)
        result = embedding_payload(key, config)
    elif operation == "clustering":
        steps(2)
        stage("cluster",config.modality)
        grouping = cluster_payload(key, config.modality, config)
        step_done()
        stage("embedding",config.modality)
        result = grouping | embedding_payload(key, config)
    else:
        steps(len(config.views)+1)
        results = []
        for modality in config.views:
            stage("cluster",modality)
            results.append(cluster_payload(key, modality, config))
            step_done()
        stage("agreement")
        agreement = []
        for i, j in combinations(range(len(results)), 2):
            a, b = results[i], results[j]
            agreement.append({"left": a["modality"], "right": b["modality"],
                              "ari": adjusted_rand_score(a["labels"], b["labels"]),
                              "nmi": normalized_mutual_info_score(a["labels"], b["labels"])})
        result = {"results": results, "agreement": agreement}
    disclosed = {name:value for name,value in vars(config).items() if name not in {"labels","position_ids","region"}}
    return {"operation": operation, "configuration": disclosed, "positions": tissue.ids,
            "dataset_info": metadata(config.dataset, key.root), "engine_revision": ENGINE_REVISION,
            "software": SOFTWARE, "compute_ms": round((perf_counter()-start)*1000, 2), **result}


def handle(operation, config, task_id=None):
    start = perf_counter()
    task = None
    try:
        effective = configuration(operation, config)
        parameters = json.dumps(effective, sort_keys=True, allow_nan=False)
        if task_id is not None:
            display = {name:value for name,value in effective.items() if name not in {"labels","position_ids","region"}}
            if not TOKEN.fullmatch(task_id) or not (task := tasks.create(task_id,operation,display)):
                raise AnalysisError("task_unavailable", "The task identifier is invalid, in use or the queue is full.")
        while not COMPUTE.acquire(timeout=.12):
            if task and tasks.cancelled(task):
                raise AnalysisError("task_cancelled", "The queued task was cancelled.")
        try:
            if task and not tasks.start(task):
                raise AnalysisError("task_cancelled", "The queued task was cancelled.")
            token = current.set(task)
            try:
                key = source_key(config.dataset, app.state.raw_dir)
                with threadpool_limits(limits=2):
                    hits = compute.cache_info().hits
                    response = compute(operation, key, parameters)
                    cached = compute.cache_info().hits > hits
                if cached:
                    stage("cache")
                if task:
                    tasks.finish(task)
            finally:
                current.reset(token)
        finally:
            COMPUTE.release()
        return response | {"cached": cached, "request_ms": round((perf_counter()-start)*1000, 2)}
    except AnalysisError as exc:
        detail = {"code": exc.code, "message": str(exc)}
        if task and exc.code != "task_cancelled":
            tasks.finish(task,error=detail)
        status = {"unknown_dataset": 404, "source_missing": 503,"task_cancelled":409,"task_unavailable":429}.get(exc.code, 422)
        raise HTTPException(status, detail=detail) from exc
    except Exception:
        if task:
            tasks.finish(task,error={"code":"server_error","message":"The local calculation failed."})
        raise


@app.get("/api/tasks/{task_id}")
def task_status(task_id: str, response: Response):
    state = tasks.snapshot(task_id) if TOKEN.fullmatch(task_id) else None
    if state is None:
        return Response(status_code=204,headers={"Cache-Control":"no-store"})
    response.headers["Cache-Control"] = "no-store"
    return state


@app.delete("/api/tasks/{task_id}")
def cancel_task(task_id: str):
    return {"cancelled": bool(TOKEN.fullmatch(task_id) and tasks.cancel(task_id))}


@app.get("/api/health")
def health():
    return {"status": "ready", "version": app.version, "engine_revision":ENGINE_REVISION}


@app.get("/api/datasets")
def datasets():
    return [metadata(key, app.state.raw_dir) for key in SPECS]


@app.get("/api/datasets/{dataset}/metadata")
def describe(dataset: str):
    if dataset not in SPECS:
        raise HTTPException(404, detail={"code": "unknown_dataset", "message": "Unknown dataset."})
    return metadata(dataset, app.state.raw_dir)


@app.get("/api/local-datasets")
def local_catalog(request: Request):
    guard(request)
    entries = {}
    for name, entry in list(SPECS.items()):
        if not entry.get("local"):
            continue
        metadata = {key: entry[key] for key in ("name", "tissue", "assay", "credit", "release_doi", "license", "paper", "reference", "local")}
        metadata["modalities"] = [{key: item[key] for key in ("id", "type", "name") if key in item} for item in entry["modalities"]]
        if "species" in entry:
            metadata["species"] = entry["species"]
        preview = entry.get("preview")
        if preview is None:
            try:
                payload = json.loads(browse_path(name,app.state.raw_dir).read_text(encoding="utf8"))
                preview,_ = preview_metadata(payload,entry["modalities"][0])
            except (OSError,ValueError,KeyError):
                preview = None
        if preview:
            metadata["preview"] = {**preview,"file":f"/api/local-datasets/{name}/preview.png"}
        entries[name] = {**metadata, "browse_file": f"/api/local-datasets/{name}/slice"}
    facts = {key: value for key in entries if (value:=FACTS.get(key)) is not None}
    return JSONResponse({"datasets":{key:entries[key] for key in facts},"facts":facts},headers={"Cache-Control":"no-store"})


@app.get("/api/local-datasets/{dataset}/slice")
def local_slice(dataset: str, request: Request):
    guard(request)
    if SPECS.get(dataset, {}).get("local"):
        try:
            folder = local_directory(app.state.raw_dir, dataset).resolve()
            path = browse_path(dataset, app.state.raw_dir)
            if path.resolve().parent == folder and not path.is_symlink() and path.is_file():
                return FileResponse(path, media_type="application/json", headers={"Cache-Control": "no-store"})
        except (OSError, ValueError):
            pass
    raise HTTPException(404, detail={"code": "unknown_dataset", "message": "Local dataset unavailable."})


@app.get("/api/local-datasets/{dataset}/preview.png")
def local_preview(dataset: str, request: Request):
    guard(request)
    entry = SPECS.get(dataset,{})
    if entry.get("local"):
        try:
            folder = local_directory(app.state.raw_dir,dataset).resolve()
            target = folder/"preview.png"
            if target.is_symlink():
                raise ValueError("Invalid local preview path.")
            if not target.is_file():
                payload=json.loads(browse_path(dataset,app.state.raw_dir).read_text(encoding="utf8"))
                generate_preview(payload,entry["modalities"][0],target)
            return FileResponse(target,media_type="image/png",headers={"Cache-Control":"no-store"})
        except (OSError,ValueError,KeyError):
            pass
    raise HTTPException(404,detail={"code":"unknown_dataset","message":"Local preview unavailable."})


@app.post("/api/preprocess")
def preprocess(config: DatasetRequest, x_studio_task: str | None = Header(default=None)):
    return handle("preprocess", config, x_studio_task)


@app.post("/api/embedding")
def embedding(config: ModelRequest, x_studio_task: str | None = Header(default=None)):
    return handle("embedding", config, x_studio_task)


@app.post("/api/graph")
def graph(config: GraphRequest, x_studio_task: str | None = Header(default=None)):
    return handle("graph", config, x_studio_task)


@app.post("/api/clustering")
def clustering(config: ClusterRequest, x_studio_task: str | None = Header(default=None)):
    return handle("clustering", config, x_studio_task)


@app.post("/api/compare")
def compare(config: CompareRequest, x_studio_task: str | None = Header(default=None)):
    return handle("compare", config, x_studio_task)


@app.post("/api/features")
def features(config: PartitionSummary, x_studio_task: str | None = Header(default=None)):
    return handle("features",config,x_studio_task)


@app.post("/api/feature")
def feature(config: SourceFeature, x_studio_task: str | None = Header(default=None)):
    return handle("feature",config,x_studio_task)


@app.post("/api/feature-search")
def feature_search(config: FeatureSearch, x_studio_task: str | None = Header(default=None)):
    return handle("feature-search", config, x_studio_task)


@app.post("/api/region")
def region(config: RegionSummary, x_studio_task: str | None = Header(default=None)):
    return handle("region",config,x_studio_task)

