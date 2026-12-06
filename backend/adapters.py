"""Source readers and assay-specific processing behind a common interface."""
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import h5py
import numpy as np
from scipy import sparse
from sklearn.decomposition import PCA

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
    spatial = file[description["key"]][:]
    if description["kind"] == "verified_bins":
        xy = np.column_stack((file[description["x"]][:], file[description["y"]][:]))
        bins = np.array([tuple(map(int, item.split("_"))) for item in ids])
        offsets = np.unique(xy - description["bin_size"] * bins, axis=0)
        if len(offsets) != 1 or set(map(tuple, xy)) != set(map(tuple, spatial)):
            raise ValueError("Position IDs and the spatial coordinate set do not corroborate bin coordinates.")
    elif description["kind"] == "matrix":
        xy = spatial[:, description["axes"]]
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


class H5ADAdapter:
    def load(self, path, descriptor):
        with h5py.File(path) as file:
            ids = tuple(file[descriptor["position_ids"]].asstr()[:])
            var = file["var"]
            symbols = tuple(var[var.attrs["_index"]].asstr()[:])
            feature_ids = tuple(var["gene_ids"].asstr()[:]) if "gene_ids" in var else symbols
            duplicates = Counter(symbols)
            names = tuple(fid if duplicates[s] > 1 else s for s, fid in zip(symbols, feature_ids))
            if len(set(ids)) != len(ids) or not all(ids) or len(set(names)) != len(names) or not all(names):
                raise ValueError("Non-unique or empty position/feature IDs.")
            xy = source_coordinates(file, ids, descriptor["coordinates"])
            x = file[descriptor["matrix_key"]]
            if isinstance(x, h5py.Dataset):
                matrix = sparse.csr_matrix(x[:])
                encoding = "dense"
            elif x.attrs["encoding-type"] == "csr_matrix":
                arrays = tuple(x[k][:] for k in ("data", "indices", "indptr"))
                matrix = sparse.csr_matrix(arrays, shape=tuple(x.attrs["shape"]))
                matrix.check_format(full_check=True)
                encoding = "csr"
            else:
                raise ValueError("Unsupported H5AD matrix encoding.")
            if matrix.shape != (len(ids), len(names)) or not np.isfinite(matrix.data).all() or (matrix.data < 0).any():
                raise ValueError("Unexpected expression shape or negative/nonfinite values.")
            matrix.sum_duplicates()
            matrix.eliminate_zeros()
            audit = {
                "encoding": encoding, "dtype": str(matrix.dtype), "nonzero": int(matrix.nnz),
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


ADAPTERS: dict[str, ModalityAdapter] = {"rna": RNAAdapter(), "protein": ProteinAdapter()}


def adapter_for(kind):
    if kind not in ADAPTERS:
        raise AnalysisError("unsupported_modality", f"No analysis adapter is registered for {kind}.")
    return ADAPTERS[kind]

