import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import h5py
import numpy as np
from scipy import sparse

from backend.adapters import adapter_for
from backend.registry import AnalysisError


def write_counts(path, encoding="csr"):
    rng = np.random.default_rng(42)
    values = rng.poisson(.65, (60, 48))
    values[:, -1] = 0
    values[0] = 0
    matrix = (sparse.csc_matrix if encoding == "csc" else sparse.csr_matrix)(values)
    with h5py.File(path, "w") as f:
        f["obs/_index"] = [f"spot-{i}".encode() for i in range(len(values))]
        f["var/_index"] = [f"chr1:{100*i}-{100*i+10}".encode() for i in range(values.shape[1])]
        f["var"].attrs["_index"] = "_index"
        f["obsm/spatial"] = np.column_stack((np.arange(len(values)) // 10, np.arange(len(values)) % 10))
        x = f.create_group("X")
        x.attrs["encoding-type"] = f"{encoding}_matrix"
        x.attrs["shape"] = matrix.shape
        for field in ("data", "indices", "indptr"):
            x[field] = getattr(matrix, field)


class AtacTests(unittest.TestCase):
    policy = {"input_state": "peak_counts_before_tfidf", "preprocessing": "tfidf_lsi", "position_ids": "obs/_index",
              "matrix_key": "X", "coordinates": {"kind": "matrix", "key": "obsm/spatial", "axes": [0, 1], "offset": [0, 0]}}

    def test_atac_sparse_lsi_and_raw_policy(self):
        adapter = adapter_for("atac")
        with TemporaryDirectory() as work:
            path = Path(work) / "counts.h5ad"
            write_counts(path, "csc")
            source = adapter.load(path, self.policy)
            self.assertTrue(sparse.isspmatrix_csr(source.matrix))
            self.assertEqual(source.audit["encoding"], "csc")
            with patch.object(sparse.csr_matrix, "toarray", side_effect=AssertionError("Do not densify ATAC")):
                first = adapter.prepare(source, self.policy)
                again = adapter.prepare(source, self.policy)
            self.assertEqual(first.ids, source.ids)
            self.assertEqual(first.record["source_features"], 48)
            self.assertEqual(first.record["selected_features"], 47)
            self.assertEqual(first.record["zero_input_positions"], 1)
            self.assertEqual(first.record["lsi_seed"], 42)
            self.assertEqual(first.record["reduction"], "LSI")
            self.assertTrue(np.isfinite(first.values).all())
            np.testing.assert_allclose(first.values, again.values, atol=1e-5)
            self.assertLessEqual(first.values.shape[1], 30)
            with self.assertRaises(AnalysisError) as rejected:
                adapter.load(path, {**self.policy, "input_state": "gene_activity"})
            self.assertEqual(rejected.exception.code, "unsupported_processing")

    def test_unsupported_assay(self):
        with self.assertRaises(AnalysisError) as rejected:
            adapter_for("metabolomics")
        self.assertEqual(rejected.exception.code, "unsupported_modality")

    def test_histone_policy_and_sparse_representation(self):
        adapter = adapter_for("histone")
        policy = {**self.policy, "input_state": "histone_peak_counts", "preprocessing": "depth_log_peak_svd", "mark": "H3K4me3"}
        with TemporaryDirectory() as work:
            path = Path(work)/"peaks.h5ad"
            write_counts(path)
            source = adapter.load(path, policy)
            with patch.object(sparse.csr_matrix, "toarray", side_effect=AssertionError("Do not densify CUT&Tag")):
                prepared = adapter.prepare(source, policy)
            self.assertEqual(prepared.record["method"], "histone_depth_log_peak_svd")
            self.assertEqual(prepared.record["mark"], "H3K4me3")
            self.assertEqual(prepared.ids, source.ids)
            self.assertTrue(np.isfinite(prepared.values).all())
            with self.assertRaises(AnalysisError):
                adapter.load(path, {**policy, "mark": "unknown"})


if __name__ == "__main__":
    unittest.main()
