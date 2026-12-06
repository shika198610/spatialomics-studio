"""Deterministic CPU analysis on verified positions; no browser expression panel input."""
from functools import lru_cache
from dataclasses import dataclass
import warnings
from math import fsum, isfinite

import numpy as np
from scipy import sparse
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import ArpackNoConvergence
from scipy.spatial.distance import cdist
from sklearn.cluster import KMeans, SpectralClustering
from backend.adapters import adapter_for
from backend.datasets import load_modality, modality_spec, positions
from backend.registry import AnalysisError
from backend.task_status import stage, stage_items

UMAP_NEIGHBORS = 15
UMAP_MIN_DIST = 0.1
N_INIT = 20
MAX_INTERACTIVE_K = 30


@lru_cache(maxsize=12)
def prepare(key, modality):
    descriptor = modality_spec(key.dataset, modality)
    stage("load_source",modality)
    source = load_modality(key, modality)
    stage({"rna":"pca","protein":"pca","atac":"lsi","histone":"svd"}.get(descriptor["type"],"prepare"),modality)
    return adapter_for(descriptor["type"]).prepare(source, descriptor)


def balance(values):
    rms = np.linalg.norm(values) / np.sqrt(len(values))
    if not np.isfinite(rms) or rms <= 0:
        raise AnalysisError("degenerate_features", "Cannot scale a zero or nonfinite modality.")
    return values / rms


def normalize_weights(modalities, weights=None):
    if not modalities:
        raise AnalysisError("invalid_weights", "Fusion requires at least one registered modality.")
    if weights is None:
        return tuple((m, 1 / len(modalities)) for m in modalities)
    if set(weights) - set(modalities):
        raise AnalysisError("unknown_modality", "Fusion weights include a modality outside the selected dataset.")
    ordered = tuple((m, weights.get(m, 0.0)) for m in modalities)
    if not all(isfinite(value) and value >= 0 for _, value in ordered):
        raise AnalysisError("invalid_weights", "Fusion weights must be finite and nonnegative.")
    maximum = max(value for _, value in ordered)
    if maximum == 0:
        raise AnalysisError("invalid_weights", "At least one fusion weight must be positive.")
    scaled = tuple((m, value / maximum) for m, value in ordered)
    total = fsum(value for _, value in scaled)
    return tuple((m, value / total) for m, value in scaled)


def fuse(representations, weights=None):
    """Balance and fuse aligned standard representations. Zero blocks are omitted."""
    active = [(m, w) for m, w in normalize_weights(tuple(representations), weights) if w > 0]
    first = representations[active[0][0]]
    if any(len(representations[m]) != len(first) for m, _ in active):
        raise AnalysisError("position_mismatch", "Positive-weight representations must have the same positions.")
    if len(active) == 1:
        return balance(first)
    return np.column_stack([np.sqrt(w) * balance(representations[m]) for m, w in active])


@lru_cache(maxsize=24)
def representation(key, modality, weights=()):
    if modality == "Spatial":
        return positions(key).xy
    if modality != "Fusion":
        return balance(prepare(key, modality).values)
    features = {m: prepare(key, m) for m, weight in weights if weight > 0}
    if any(block.ids != positions(key).ids for block in features.values()):
        raise AnalysisError("position_mismatch", "Modality adapters returned different position orders.")
    stage("fusion")
    return fuse({m: block.values for m, block in features.items()},
                {m: weight for m, weight in weights if weight > 0})


@dataclass
class Graph:
    neighbors: np.ndarray
    distances: np.ndarray
    edges: np.ndarray
    affinity: sparse.csr_matrix
    bandwidth: float
    components: int


def ordered_neighbors(values, k):
    n = len(values)
    if not 0 < k < n:
        raise AnalysisError("invalid_k", "K must be smaller than the number of positions.")
    neighbors = np.empty((n, k), dtype=np.int32)
    distances = np.empty((n, k), dtype=np.float64)
    stage("knn")
    stage_items(0,n)
    # Bound temporary memory. Stable ordering breaks exact ties by verified slice row.
    for start in range(0, n, 128):
        block = cdist(values[start:start+128], values, metric="euclidean")
        row = np.arange(len(block))
        block[row, start + row] = np.inf
        order = np.argsort(block, axis=1, kind="stable")[:, :k]
        neighbors[start:start+len(block)] = order
        distances[start:start+len(block)] = np.take_along_axis(block, order, axis=1)
        stage_items(start+len(block),n)
    return neighbors, distances


def graph_from_order(neighbors, distances, k):
    stage("graph_statistics")
    n = len(neighbors)
    if not 0 < k <= neighbors.shape[1]:
        raise AnalysisError("invalid_k", "K must be smaller than the number of positions.")
    neighbors, distances = neighbors[:, :k], distances[:, :k]
    positive = distances[distances > 0]
    sigma = float(np.median(positive)) if positive.size else 1.0
    weights = np.exp(-np.minimum(0.5 * (distances / sigma)**2, 700))
    directed = sparse.csr_matrix((weights.ravel(), (np.repeat(np.arange(n), k), neighbors.ravel())), shape=(n,n))
    affinity = directed.maximum(directed.T).tocsr()
    unique = sparse.triu(affinity, k=1).tocoo()
    edges = np.column_stack((unique.row, unique.col))
    components = connected_components(affinity, directed=False, return_labels=False)
    return Graph(neighbors, distances, edges, affinity, sigma, int(components))


def knn(values, k):
    return graph_from_order(*ordered_neighbors(values, k), k)


@lru_cache(maxsize=16)
def graph_order(key, modality, weights):
    values = representation(key, modality, weights)
    return ordered_neighbors(values, min(MAX_INTERACTIVE_K, len(values) - 1))


@lru_cache(maxsize=24)
def graph(key, modality, weights, k):
    return graph_from_order(*graph_order(key, modality, weights), k)


def canonical_representation(modality, weights=()):
    if modality != "Fusion":
        return modality, ()
    active = tuple((m, value) for m, value in weights if value > 0)
    return (active[0][0], ()) if len(active) == 1 else ("Fusion", active)


@lru_cache(maxsize=24)
def embed(key, modality, weights, seed):
    from umap import UMAP

    modality, weights = canonical_representation(modality, weights)
    values = representation(key, modality, weights)
    # UMAP expects the first precomputed neighbor to be self.
    g = graph(key, modality, weights, UMAP_NEIGHBORS - 1)
    ids = np.column_stack((np.arange(len(values), dtype=np.int32), g.neighbors))
    deltas = np.column_stack((np.zeros(len(values)), g.distances)).astype(np.float32)
    model = UMAP(n_neighbors=UMAP_NEIGHBORS, min_dist=UMAP_MIN_DIST, n_components=2,
                 random_state=seed, n_jobs=1, metric="euclidean", init="random",
                 force_approximation_algorithm=True, precomputed_knn=(ids, deltas, None))
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message="precomputed_knn.*")
        stage("umap",modality)
        points = model.fit_transform(values)
    if points.shape != (len(values), 2) or not np.isfinite(points).all():
        raise AnalysisError("embedding_failed", "UMAP did not return finite 2D coordinates.")
    return points


@lru_cache(maxsize=48)
def cluster(key, modality, weights, algorithm, count, seed, k):
    modality, weights = canonical_representation(modality, weights)
    notes = []
    spectral = None
    values = representation(key, modality, weights)
    if algorithm == "kmeans":
        model = KMeans(n_clusters=count, random_state=seed, init="k-means++", n_init=N_INIT, algorithm="lloyd")
    else:
        g = graph(key, modality, weights, k)
        if g.components > count:
            raise AnalysisError("disconnected_graph", "The graph has more components than clusters. Increase K or the cluster count.")
        if g.components > 1:
            notes.append("disconnected_graph")
        spectral = {"k": k, "components": g.components, "bandwidth": g.bandwidth,
                    "affinity": "gaussian_max_union", "eigen_solver": "arpack", "assign_labels": "kmeans"}
        model = SpectralClustering(n_clusters=count, random_state=seed, affinity="precomputed",
                                   eigen_solver="arpack", assign_labels="kmeans", n_init=N_INIT)
        values = g.affinity
    try:
        with warnings.catch_warnings(record=True) as observed:
            warnings.simplefilter("always")
            stage(algorithm,modality)
            assigned = model.fit_predict(values)
    except (ArpackNoConvergence, ValueError, RuntimeError) as exc:
        raise AnalysisError("clustering_failed", "Clustering failed with these parameters.") from exc
    if len(np.unique(assigned)) != count:
        raise AnalysisError("clustering_failed", "The algorithm produced fewer distinct clusters than requested.")
    if any("not fully connected" not in str(item.message) for item in observed):
        notes.append("algorithm_warning")
    # Stable neutral numbering in order of first position; no cross-model matching.
    remap = {label: i for i, label in enumerate(dict.fromkeys(assigned))}
    labels = np.array([remap[label] for label in assigned], dtype=np.int32)
    return labels, notes, spectral

