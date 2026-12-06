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
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sklearn.metrics import adjusted_rand_score, normalized_mutual_info_score
from threadpoolctl import threadpool_limits

from backend import analysis
from backend.adapters import adapter_for
from backend.datasets import load_modality, metadata, modality_spec, positions, source_key
from backend.registry import AnalysisError, RAW, SPECS, modalities

app = FastAPI(title="SpatialOmics Studio", version="0.3.0")
app.state.raw_dir = Path(os.environ.get("STUDIO_RAW_DIR", RAW)).resolve()
COMPUTE = Lock()
SOURCE_DIR = Path(__file__).parent
ENGINE_REVISION = hashlib.sha256(b"".join((SOURCE_DIR / name).read_bytes()
    for name in ("registry.py", "datasets.py", "adapters.py", "analysis.py", "main.py"))).hexdigest()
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


def configuration(operation, request):
    available = tuple(modalities(request.dataset))
    result = request.model_dump()
    if operation == "preprocess":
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
    return {"neighbors": result.neighbors.tolist(), "distances": result.distances.tolist(),
            "display_edges": edges[display_indices].tolist(),
            "statistics": {"nodes": n, "directed_edges": n*k, "undirected_edges": len(edges),
                           "mean_undirected_degree": 2*len(edges)/n, "components": result.components,
                           "display_edges": len(display_indices), "metric": "euclidean"},
            "representation": "source_coordinates" if mod == "Spatial" else "balanced_pca"}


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
    if operation == "preprocess":
        result = {"modalities": {m: analysis.prepare(key, m).record for m in modalities(config.dataset)},
                  "audit": {m: load_modality(key, m).audit for m in modalities(config.dataset)}}
    elif operation == "graph":
        result = graph_payload(key, config)
    elif operation == "embedding":
        result = embedding_payload(key, config)
    elif operation == "clustering":
        result = cluster_payload(key, config.modality, config) | embedding_payload(key, config)
    else:
        results = [cluster_payload(key, m, config) for m in config.views]
        agreement = []
        for i, j in combinations(range(len(results)), 2):
            a, b = results[i], results[j]
            agreement.append({"left": a["modality"], "right": b["modality"],
                              "ari": adjusted_rand_score(a["labels"], b["labels"]),
                              "nmi": normalized_mutual_info_score(a["labels"], b["labels"])})
        result = {"results": results, "agreement": agreement}
    return {"operation": operation, "configuration": vars(config), "positions": tissue.ids,
            "dataset_info": metadata(config.dataset, key.root), "engine_revision": ENGINE_REVISION,
            "software": SOFTWARE, "compute_ms": round((perf_counter()-start)*1000, 2), **result}


def handle(operation, config):
    start = perf_counter()
    try:
        key = source_key(config.dataset, app.state.raw_dir)
        parameters = json.dumps(configuration(operation, config), sort_keys=True, allow_nan=False)
        with COMPUTE, threadpool_limits(limits=2):
            hits = compute.cache_info().hits
            response = compute(operation, key, parameters)
            cached = compute.cache_info().hits > hits
        return response | {"cached": cached, "request_ms": round((perf_counter()-start)*1000, 2)}
    except AnalysisError as exc:
        status = {"unknown_dataset": 404, "source_missing": 503}.get(exc.code, 422)
        raise HTTPException(status, detail={"code": exc.code, "message": str(exc)}) from exc


@app.get("/api/health")
def health():
    return {"status": "ready", "version": app.version}


@app.get("/api/datasets")
def datasets():
    return [metadata(key, app.state.raw_dir) for key in SPECS]


@app.get("/api/datasets/{dataset}/metadata")
def describe(dataset: str):
    if dataset not in SPECS:
        raise HTTPException(404, detail={"code": "unknown_dataset", "message": "Unknown dataset."})
    return metadata(dataset, app.state.raw_dir)


@app.post("/api/preprocess")
def preprocess(config: DatasetRequest):
    return handle("preprocess", config)


@app.post("/api/embedding")
def embedding(config: ModelRequest):
    return handle("embedding", config)


@app.post("/api/graph")
def graph(config: GraphRequest):
    return handle("graph", config)


@app.post("/api/clustering")
def clustering(config: ClusterRequest):
    return handle("clustering", config)


@app.post("/api/compare")
def compare(config: CompareRequest):
    return handle("compare", config)

