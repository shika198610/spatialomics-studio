"""Source readers and assay-specific processing behind a common interface."""
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import h5py
import numpy as np
from scipy import sparse
from sklearn.decomposition import PCA, TruncatedSVD

from backend.registry import AnalysisError

PCA_SEED = 42
RNA_MIN_POSITIONS = 10
RNA_FEATURES = 2000
RNA_TOTAL = 10_000


@dataclass
class LoadedModality:
    ids: tuple[str, ...]
    coordinates: np.ndarray
    matrix: sparse.csr_matrix
    names: tuple[str, ...]
    feature_ids: tuple[str, ...]
    audit: dict


@dataclass
class PreparedModality:
    ids: tuple[str, ...]
    values: np.ndarray
    record: dict


class ModalityAdapter(Protocol):
    def load(self, path: Path, descriptor: dict) -> LoadedModality: ...
    def prepare(self, source: LoadedModality, descriptor: dict) -> PreparedModality: ...


def source_coordinates(file, ids, description):
    if description["kind"] in ("columns", "indexed_columns"):
        xy = np.column_stack((file[description["x"]][:], file[description["y"]][:]))
        if description["kind"] == "indexed_columns":
            coordinate_ids = tuple(file[description["ids"]].asstr()[:])
            if len(coordinate_ids) != len(xy) or len(set(coordinate_ids)) != len(coordinate_ids) or set(ids) != set(coordinate_ids):
                raise ValueError("Spatial metadata and measurements do not have the same unique position IDs.")
            rows = {key: i for i, key in enumerate(coordinate_ids)}
            xy = xy[[rows[key] for key in ids]]
    elif description["kind"] == "verified_bins":
        spatial = file[description["key"]][:]
        xy = np.column_stack((file[description["x"]][:], file[description["y"]][:]))
        bins = np.array([tuple(map(int, item.split("_"))) for item in ids])
        offsets = np.unique(xy - description["bin_size"] * bins, axis=0)
        if len(offsets) != 1 or set(map(tuple, xy)) != set(map(tuple, spatial)):
            raise ValueError("Position IDs and the spatial coordinate set do not corroborate bin coordinates.")
    elif description["kind"] == "matrix":
        xy = file[description["key"]][:][:, description["axes"]]
    else:
        raise ValueError("Unsupported coordinate format.")
    if xy.shape != (len(ids), 2) or not np.isfinite(xy).all() or len(np.unique(xy, axis=0)) != len(ids):
        raise ValueError("Invalid source coordinates.")
    return xy + np.asarray(description["offset"])


def pca_scores(matrix, limit):
    if not matrix.shape[1]:
        raise AnalysisError("degenerate_features", "No variable features for PCA.")
    matrix -= matrix.mean(axis=0)
    matrix /= matrix.std(axis=0)
    dimensions = min(limit, matrix.shape[0] - 1, matrix.shape[1])
    model = PCA(n_components=dimensions, svd_solver="randomized", random_state=PCA_SEED)
    scores = model.fit_transform(matrix)
    cutoff = model.singular_values_[0] * np.finfo(np.float64).eps * max(matrix.shape)
    keep = model.singular_values_ > cutoff
    scores = scores[:, keep]
    if not scores.shape[1] or not np.isfinite(scores).all():
        raise AnalysisError("degenerate_features", "PCA returned no finite, nonconstant components.")
    return scores, float(model.explained_variance_ratio_[keep].sum())


def scale_sparse_rows(matrix, scale):
    for start in range(0,matrix.shape[0],128):
        end=min(start+128,matrix.shape[0])
        offsets=matrix.indptr[start:end+1]
        matrix.data[offsets[0]:offsets[-1]] *= scale[start:end].repeat(np.diff(offsets))


def scale_sparse_columns(matrix, scale):
    for start in range(0,matrix.nnz,262_144):
        end=min(start+262_144,matrix.nnz)
        matrix.data[start:end] *= scale[matrix.indices[start:end]]


class H5ADAdapter:
    requires_sparse = False

    def load(self, path, descriptor):
        with h5py.File(path) as container:
            file = container[descriptor.get("group", "/")]
            ids = tuple(file[descriptor["position_ids"]].asstr()[:])
            var = file["var"]
            symbols = tuple(var[var.attrs["_index"]].asstr()[:])
            feature_key = descriptor.get("feature_ids", "gene_ids")
            feature_ids = tuple(var[feature_key].asstr()[:]) if feature_key in var else symbols
            duplicates = Counter(symbols)
            names = tuple(fid if duplicates[s] > 1 else s for s, fid in zip(symbols, feature_ids))
            if len(set(ids)) != len(ids) or not all(ids) or len(set(names)) != len(names) or not all(names):
                raise ValueError("Non-unique or empty position/feature IDs.")
            coordinates = descriptor["coordinates"]
            xy = source_coordinates(container[coordinates["group"]] if "group" in coordinates else file, ids, coordinates)
            x = file[descriptor["matrix_key"]]
            if isinstance(x, h5py.Dataset):
                if self.requires_sparse:
                    raise ValueError("This high-dimensional assay requires a sparse matrix.")
                matrix = sparse.csr_matrix(x[:])
                encoding = "dense"
            elif x.attrs.get("encoding-type") in ("csr_matrix", "csc_matrix"):
                arrays = tuple(x[k][:] for k in ("data", "indices", "indptr"))
                encoding = x.attrs["encoding-type"][:3]
                constructor = sparse.csr_matrix if encoding == "csr" else sparse.csc_matrix
                stored = constructor(arrays, shape=tuple(x.attrs["shape"]))
                stored.check_format(full_check=True)
                matrix = stored.tocsr()
            else:
                raise ValueError("Unsupported H5AD matrix encoding.")
            if matrix.shape != (len(ids), len(names)) or not np.isfinite(matrix.data).all() or (matrix.data < 0).any():
                raise ValueError("Unexpected expression shape or negative/nonfinite values.")
            matrix.sum_duplicates()
            matrix.eliminate_zeros()
            audit = {
                "encoding": encoding, "dtype": str(matrix.dtype), "nonzero": int(matrix.nnz),
                "shape": list(matrix.shape), "obsm": list(file.get("obsm", {})),
                "raw": "raw" in file, "layers": list(file.get("layers", {})),
                "obs": list(file["obs"]), "var": list(var), "uns": list(file.get("uns", {})),
                "integer_valued": bool(np.all(matrix.data == np.floor(matrix.data))),
                "duplicate_symbols": sorted(s for s, count in duplicates.items() if count > 1),
                "declared_input_state": descriptor["input_state"],
            }
            self.validate_state(descriptor, audit)
        return LoadedModality(ids, xy, matrix, names, feature_ids, audit)

    def summarize(self, source, dense, selected, eligible, limit, method):
        scores, explained = pca_scores(dense, limit)
        return PreparedModality(source.ids, scores, {
            "method": method, "source_features": source.matrix.shape[1],
            "eligible_features": eligible, "selected_features": len(selected),
            "feature_ids": [source.feature_ids[i] for i in selected],
            "feature_names": [source.names[i] for i in selected],
            "components": scores.shape[1], "pca_seed": PCA_SEED, "pca_solver": "randomized",
            "reduction": "PCA",
            "explained_fraction": explained,
            "zero_input_positions": int(np.count_nonzero(source.matrix.getnnz(axis=1) == 0)),
        })


class RNAAdapter(H5ADAdapter):
    def validate_state(self, descriptor, audit):
        if (descriptor["input_state"] != "count_like_before_total_log" or
                descriptor["preprocessing"] != "total_log1p" or not audit["integer_valued"]):
            raise AnalysisError("unsupported_processing", "RNA adapter requires the registered count-like input policy.")

    def prepare(self, source, descriptor):
        matrix = source.matrix
        keep = np.flatnonzero(np.asarray(matrix.getnnz(axis=0)) >= RNA_MIN_POSITIONS)
        totals = np.asarray(matrix.sum(axis=1, dtype=np.float64)).ravel()
        multipliers = np.divide(RNA_TOTAL, totals, out=np.zeros_like(totals), where=totals > 0)
        transformed = matrix[:, keep].multiply(multipliers[:, None]).tocsr()
        np.log1p(transformed.data, out=transformed.data)
        mean = np.asarray(transformed.mean(axis=0)).ravel()
        variance = np.asarray(transformed.power(2).mean(axis=0)).ravel() - mean**2
        valid = np.flatnonzero(variance > 1e-12)
        ranked = valid[np.argsort(-variance[valid], kind="stable")[:RNA_FEATURES]]
        return self.summarize(source, transformed[:, ranked].toarray(),
                              keep[ranked], len(valid), 50, "total_log1p_variance_zscore")


class ProteinAdapter(H5ADAdapter):
    POLICIES = {"adt_input_before_clr": "clr", "published_adt_unknown_normalization": "published_x"}

    def validate_state(self, descriptor, audit):
        expected = self.POLICIES.get(descriptor["input_state"])
        if expected is None or expected != descriptor["preprocessing"]:
            raise AnalysisError("unsupported_processing", "Protein adapter requires an explicit registered ADT policy.")

    def prepare(self, source, descriptor):
        dense = source.matrix.toarray().astype(np.float64, copy=False)
        clr = descriptor["preprocessing"] == "clr"
        if clr:
            dense = np.log1p(dense / np.exp(np.log1p(dense).mean(axis=1, keepdims=True)))
        keep = np.flatnonzero(dense.var(axis=0) > 1e-12)
        return self.summarize(source, dense[:, keep], keep, len(keep), 20,
                              "clr_zscore" if clr else "published_x_zscore")


class ATACAdapter(H5ADAdapter):
    requires_sparse = True
    SEED = 42
    COMPONENTS = 30
    DEPTH_THRESHOLD = 0.70

    def validate_state(self, descriptor, audit):
        if (descriptor["input_state"] != "peak_counts_before_tfidf" or
                descriptor["preprocessing"] != "tfidf_lsi" or not audit["integer_valued"]):
            raise AnalysisError("unsupported_processing", "ATAC TF-IDF requires registered sparse peak counts.")

    def prepare(self, source, descriptor):
        counts = source.matrix
        n = counts.shape[0]
        prevalence = np.asarray(counts.getnnz(axis=0)).ravel()
        minimum = min(10, max(2, n // 20))
        eligible = np.flatnonzero(prevalence >= minimum)
        dimensions = min(self.COMPONENTS + 1, n - 1, len(eligible) - 1)
        if dimensions < 2:
            raise AnalysisError("degenerate_features", "Too few retained accessibility peaks for LSI.")
        total = np.asarray(counts.sum(axis=1, dtype=np.float64)).ravel()
        scale = np.divide(10_000, total, out=np.zeros_like(total), where=total > 0)
        idf = np.log1p(n / prevalence[eligible])
        transformed = counts[:, eligible].astype(np.float32, copy=False)
        scale_sparse_rows(transformed, scale.astype(np.float32))
        scale_sparse_columns(transformed, idf.astype(np.float32))
        np.log1p(transformed.data, out=transformed.data)
        model = TruncatedSVD(n_components=dimensions, n_iter=7, random_state=self.SEED)
        scores = model.fit_transform(transformed)
        depth = np.log1p(total)
        nonzero = total > 0
        first = scores[nonzero, 0]
        measured_depth = depth[nonzero]
        correlation = None
        if len(first) >= 3 and np.std(first) > 0 and np.std(measured_depth) > 0:
            correlation = float(np.corrcoef(first, measured_depth)[0, 1])
        remove_first = correlation is not None and abs(correlation) >= self.DEPTH_THRESHOLD
        cutoff = model.singular_values_[0] * np.finfo(np.float32).eps
        chosen = np.flatnonzero(model.singular_values_ > cutoff)
        if remove_first:
            chosen = chosen[chosen != 0]
        chosen = chosen[:self.COMPONENTS]
        values = scores[:, chosen]
        if not values.shape[1] or not np.isfinite(values).all():
            raise AnalysisError("degenerate_features", "LSI returned no finite, informative components.")
        return PreparedModality(source.ids, values, {
            "method": "peak_tfidf_lsi", "reduction": "LSI", "source_features": counts.shape[1],
            "eligible_features": len(eligible), "selected_features": len(eligible),
            "feature_ids": [source.feature_ids[i] for i in eligible],
            "feature_names": [source.names[i] for i in eligible],
            "components": values.shape[1], "lsi_seed": self.SEED, "svd_iterations": 7,
            "minimum_detected_positions": minimum, "explained_fraction": float(model.explained_variance_ratio_[chosen].sum()),
            "first_component_depth_pearson": correlation, "depth_correlation_threshold": self.DEPTH_THRESHOLD,
            "dropped_first_component": remove_first, "retained_component_indices": (chosen + 1).tolist(),
            "zero_input_positions": int(np.count_nonzero(~nonzero)),
        })


class HistoneAdapter(H5ADAdapter):
    requires_sparse = True
    MARKS = {"H3K27ac", "H3K4me3"}
    FEATURES = 12_000

    def validate_state(self, descriptor, audit):
        if (descriptor.get("mark") not in self.MARKS or descriptor["input_state"] != "histone_peak_counts" or
                descriptor["preprocessing"] != "depth_log_peak_svd" or not audit["integer_valued"]):
            raise AnalysisError("unsupported_processing", "Histone analysis requires registered H3K27ac or H3K4me3 CUT&Tag peak counts.")

    def prepare(self, source, descriptor):
        counts = source.matrix
        minimum = min(10, max(2, counts.shape[0] // 20))
        retained = np.flatnonzero(np.asarray(counts.getnnz(axis=0)).ravel() >= minimum)
        total = np.asarray(counts.sum(axis=1, dtype=np.float64)).ravel()
        depth_scale = np.divide(10_000, total, out=np.zeros_like(total), where=total > 0)
        transformed = counts[:, retained].astype(np.float32, copy=False)
        scale_sparse_rows(transformed, depth_scale.astype(np.float32))
        np.log1p(transformed.data, out=transformed.data)
        mean = np.asarray(transformed.mean(axis=0)).ravel()
        variance = np.asarray(transformed.power(2).mean(axis=0)).ravel() - mean**2
        eligible = np.flatnonzero(variance > 1e-8)
        ranked = eligible[np.argsort(-variance[eligible], kind="stable")[:self.FEATURES]]
        dimensions = min(30, counts.shape[0]-1, len(ranked)-1)
        if dimensions < 2:
            raise AnalysisError("degenerate_features", "Too few variable CUT&Tag peaks for sparse SVD.")
        model = TruncatedSVD(n_components=dimensions, n_iter=7, random_state=42)
        scores = model.fit_transform(transformed[:, ranked])
        keep = model.singular_values_ > model.singular_values_[0] * np.finfo(np.float32).eps
        values = scores[:, keep]
        if not values.shape[1] or not np.isfinite(values).all():
            raise AnalysisError("degenerate_features", "CUT&Tag SVD returned no finite components.")
        selected = retained[ranked]
        return PreparedModality(source.ids, values, {
            "method": "histone_depth_log_peak_svd", "mark": descriptor["mark"], "reduction": "SVD",
            "source_features": counts.shape[1], "eligible_features": len(eligible),
            "selected_features": len(selected), "feature_ids": [source.feature_ids[i] for i in selected],
            "feature_names": [source.names[i] for i in selected], "components": values.shape[1],
            "svd_seed": 42, "svd_iterations": 7, "target_total": 10_000, "minimum_detected_positions": minimum,
            "explained_fraction": float(model.explained_variance_ratio_[keep].sum()),
            "zero_input_positions": int(np.count_nonzero(total == 0)),
        })


ADAPTERS: dict[str, ModalityAdapter] = {
    "rna": RNAAdapter(), "protein": ProteinAdapter(), "atac": ATACAdapter(), "histone": HistoneAdapter(),
}


def adapter_for(kind):
    if kind not in ADAPTERS:
        raise AnalysisError("unsupported_modality", f"No analysis adapter is registered for {kind}.")
    return ADAPTERS[kind]

