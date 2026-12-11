from types import SimpleNamespace
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

import numpy as np
from scipy.sparse import csr_matrix

from backend import interpret
from backend.datasets import DatasetKey
from backend.registry import AnalysisError


class SourceFeatureTests(TestCase):
    def test_full_catalog_search_uses_names_and_ids_and_pages_in_source_order(self):
        names = ("Gene alpha", "ATAC peak") + tuple(f"Gene {i}" for i in range(35))
        identifiers = ("GENE", "chr2:100-200") + tuple(f"id-{i}" for i in range(35))
        source = SimpleNamespace(names=names, feature_ids=identifiers)
        args = SimpleNamespace(modality="Feature", query=" gEnE ", offset=0)
        with patch.object(interpret, "load_modality", return_value=source):
            first = interpret.search(None, args)
            self.assertEqual(first["total"], 36)
            self.assertEqual(len(first["features"]), 30)
            self.assertEqual(first["features"][0], {"column":0,"name":"Gene alpha","id":"GENE"})
            args.offset = 30
            self.assertEqual(len(interpret.search(None, args)["features"]), 6)
            args.offset = 0
            args.query = "CHR2:"
            self.assertEqual(interpret.search(None, args)["features"][0]["column"], 1)
            args.query = "unknown"
            self.assertEqual(interpret.search(None, args)["features"], [])

    def test_sparse_values_and_detections_include_implicit_zeros(self):
        matrix = csr_matrix([[2,2,0],[0,2,0],[4,2,3],[4,2,0]],dtype=np.float64)
        size,total,positive=interpret.sparse_moments(matrix,np.array([0,0,1,1]),3)
        np.testing.assert_array_equal(size,[2,2,0])
        np.testing.assert_array_equal(total,[[2,4,0],[8,4,3],[0,0,0]])
        np.testing.assert_array_equal(positive,[[1,2,0],[2,2,1],[0,0,0]])

    def test_partition_order_and_labels_are_checked(self):
        with self.assertRaisesRegex(AnalysisError,"order"):
            interpret.validate_partition(("a","b"),["b","a"],[1,0],2)
        with self.assertRaisesRegex(AnalysisError,"valid cluster"):
            interpret.validate_partition(("a","b"),["a","b"],[0,2],2)

    def test_summary_rank_region_small_group_and_sparse_column(self):
        source=SimpleNamespace(matrix=csr_matrix([[0,2,0],[1,2,0],[4,2,5],[3,2,0]],dtype=np.float64),
                               names=("alpha","constant","rare"),feature_ids=("a","c","r"))
        tissue=SimpleNamespace(ids=("w","x","y","z"))
        args=SimpleNamespace(modality="ATAC",position_ids=list(tissue.ids),labels=[0,0,1,1],groups=3,
                             cluster=1,limit=10,query="")
        with patch.object(interpret,"load_modality",return_value=source), patch.object(interpret,"modality_spec",return_value={"type":"atac"}):
            key=DatasetKey("fixture",Path(),(),())
            interpret.moments.cache_clear()
            result=interpret.summarize(key,args,tissue)
            assert result["source_features"]==3
            assert [item["id"] for item in result["features"]]==["a"]
            assert result["features"][0]["means"]==[.5,3.5,None]
            assert result["features"][0]["delta"]==3
            assert result["features"][0]["detection"]==[.5,1,None]
            args.cluster=2
            assert not interpret.summarize(key,args,tissue)["features"]
            roi=SimpleNamespace(modality="ATAC",region=["y"],limit=10,query="")
            assert interpret.summarize(key,roi,tissue)["groups"]==[3,1]
            detail=interpret.detail(key,SimpleNamespace(modality="ATAC",column=0),tissue)
            assert detail["values"]==[0,1,4,3] and detail["id"]=="a"
            interpret.moments.cache_clear()
