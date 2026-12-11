import hashlib
import json
import os
from pathlib import Path
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch

import h5py
import numpy as np
from scipy.spatial.distance import cdist
from threadpoolctl import threadpool_limits
from fastapi import HTTPException

from backend import analysis, datasets
from backend.datasets import load_modality, positions, source_key
from backend.registry import AnalysisError, PUBLIC, SPECS, FACTS
from backend.main import ClusterRequest, CompareRequest, DatasetRequest, GraphRequest, app, configuration, handle


source_matrix_required = unittest.skipIf(
    os.environ.get("STUDIO_SKIP_SOURCE_INTEGRATION") == "1",
    "requires original source matrices; covered by the full-data integration run",
)


class CoreTests(unittest.TestCase):
    def test_ties_edges_and_affinity(self):
        points=np.array([[0,0],[1,0],[0,1],[0,3]])
        graph=analysis.knn(points,1)
        np.testing.assert_array_equal(graph.neighbors[:,0],[1,0,0,2])
        np.testing.assert_array_equal(graph.distances[:,0],[1,1,1,2])
        np.testing.assert_array_equal(graph.edges,[[0,1],[0,2],[2,3]])
        self.assertEqual(graph.components,1)
        np.testing.assert_array_equal(graph.affinity.toarray(),graph.affinity.T.toarray())
        self.assertAlmostEqual(graph.affinity[0,1],np.exp(-.5))
        self.assertAlmostEqual(graph.affinity[2,3],np.exp(-2))
        self.assertEqual(graph.affinity.diagonal().sum(),0)
        with self.assertRaises(AnalysisError):
            analysis.knn(points,4)

    @source_matrix_required
    def test_graph_prefix_cache_matches_fresh_graphs(self):
        key = source_key("hln")
        analysis.graph.cache_clear()
        analysis.graph_order.cache_clear()
        for modality in ("Spatial", "RNA", "Protein"):
            values = analysis.representation(key, modality, ())
            with patch.object(analysis, "ordered_neighbors", wraps=analysis.ordered_neighbors) as calculate:
                snapshots = [analysis.graph(key, modality, (), k) for k in (3, 7, 14, 30)]
                calculate.assert_called_once()
                np.testing.assert_array_equal(calculate.call_args.args[0], values)
                self.assertEqual(calculate.call_args.args[1], 30)
            for k, cached in zip((3, 7, 14, 30), snapshots):
                fresh = analysis.knn(values, k)
                np.testing.assert_array_equal(cached.neighbors, fresh.neighbors)
                np.testing.assert_array_equal(cached.distances, fresh.distances)
                np.testing.assert_array_equal(cached.edges, fresh.edges)
                self.assertEqual(cached.bandwidth, fresh.bandwidth)
                self.assertEqual(cached.components, fresh.components)
                self.assertEqual((cached.affinity != fresh.affinity).nnz, 0)

    def test_three_modality_synthetic_fusion_geometry(self):
        blocks={"A":np.array([[1.,2],[3,1],[0,1]]),
                "B":np.array([[0.],[5],[3]]),
                "C":np.array([[1.,1],[1,3],[0,7]])}
        expected={m:cdist(analysis.balance(z),analysis.balance(z),"sqeuclidean") for m,z in blocks.items()}
        for weights in [None,{"A":2.,"B":3,"C":5},{"A":4.,"B":0,"C":1},{"C":1.}]:
            normalized=dict(analysis.normalize_weights(tuple(blocks),weights))
            output=analysis.fuse(blocks,weights)
            self.assertAlmostEqual(sum(normalized.values()),1)
            np.testing.assert_allclose(cdist(output,output,"sqeuclidean"),
                                      sum(normalized[m]*expected[m] for m in blocks),atol=1e-12)
        self.assertEqual(dict(analysis.normalize_weights(("A","B"),{"A":1e300,"B":3e300})),{"A":.25,"B":.75})
        for invalid,code in [({}, "invalid_weights"),({"A":0},"invalid_weights"),
                             ({"A":-1},"invalid_weights"),({"A":np.inf},"invalid_weights"),
                             ({"D":1},"unknown_modality")]:
            with self.assertRaises(AnalysisError) as failure:
                analysis.fuse(blocks,invalid)
            self.assertEqual(failure.exception.code,code)
        with self.assertRaises(AnalysisError):
            analysis.fuse({"A":np.zeros_like(blocks["A"])})
        with self.assertRaises(AnalysisError):
            analysis.fuse({"A":blocks["A"],"B":blocks["B"][:2]})
        np.testing.assert_array_equal(analysis.fuse({"A":blocks["A"],"B":np.zeros_like(blocks["B"])},{"A":1.}),
                                      analysis.balance(blocks["A"]))

    def test_invalid_or_missing_source(self):
        with TemporaryDirectory() as folder, patch.object(app.state,"raw_dir",Path(folder)):
            with self.assertRaises(HTTPException) as missing:
                handle("preprocess",DatasetRequest(dataset="hln"))
            self.assertEqual(missing.exception.status_code,503)
            self.assertEqual(missing.exception.detail["code"],"source_missing")
            (Path(folder)/"adata_RNA.h5ad").write_bytes(b"corrupted")
            with self.assertRaises(HTTPException) as invalid:
                handle("preprocess",DatasetRequest(dataset="hln"))
            self.assertEqual(invalid.exception.detail["code"],"source_invalid")
            self.assertEqual(handle("graph",GraphRequest(dataset="hln"))["statistics"]["nodes"],3484)

    def test_spectral_disconnection_reports_failure(self):
        x=np.array([[0.],[0.1],[10.],[10.1],[20.],[20.1]])
        with patch.object(analysis,"graph",return_value=analysis.knn(x,1)), patch.object(analysis,"representation",return_value=x):
            with self.assertRaises(AnalysisError) as failure:
                analysis.cluster(("test_components",),"RNA",(),"spectral",2,42,1)
            self.assertEqual(failure.exception.code,"disconnected_graph")

    @source_matrix_required
    def test_full_inputs_and_finite_rank(self):
        for dataset,shape in {"hln":(3484,18085,31),"spleen":(2568,32285,21),"thymus":(4697,23622,51)}.items():
            with self.subTest(dataset=dataset),threadpool_limits(limits=2):
                key=source_key(dataset,app.state.raw_dir)
                canonical=positions(key)
                browse=json.loads((PUBLIC/SPECS[dataset]["browse_file"]).read_text(encoding="utf8"))
                self.assertEqual(list(canonical.ids),[row[0] for row in browse["spots"]])
                for mode,features,limit in [("RNA",shape[1],50),("Protein",shape[2],20)]:
                    self.assertEqual(load_modality(key,mode).matrix.shape,(shape[0],features))
                    result=analysis.prepare(key,mode)
                    self.assertEqual(result.ids,canonical.ids)
                    self.assertEqual(result.values.shape,(shape[0],result.record["components"]))
                    self.assertTrue(0<result.values.shape[1]<=limit and np.isfinite(result.values).all())
                    first=analysis.cluster(key,mode,(),"kmeans",6,42,0)[0]
                    edge=analysis.cluster(key,"Fusion",((mode,1.),),"kmeans",6,42,0)[0]
                    np.testing.assert_array_equal(first,edge)

    def test_single_dual_registry_and_shuffled_or_unmatched_positions(self):
        with TemporaryDirectory() as directory:
            root=Path(directory)
            ids=[f"spot-{i}" for i in range(12)]
            xy=np.column_stack((np.arange(12),np.arange(12)%3))
            matrix=np.column_stack((np.arange(1,13),np.arange(12,0,-1),np.arange(12)%3+1))
            browse={"spots":[[key,*p] for key,p in zip(ids,xy.tolist())]}
            (root/"synthetic.json").write_text(json.dumps(browse),encoding="utf8")

            def save(mode, kind, ordering, wrong_id=False, wrong_coordinate=False):
                path=root/f"{mode}.h5ad"
                block_ids=[ids[i] for i in ordering]
                if wrong_id:
                    block_ids[-1]="unpaired"
                coordinates=xy[ordering].copy()
                if wrong_coordinate:
                    coordinates[-1,1]+=3
                with h5py.File(path,"w") as source:
                    source["obs/_index"]=np.array(block_ids,dtype="S")
                    source["var/_index"]=np.array(["one","two","three"],dtype="S")
                    source["var"].attrs["_index"]="_index"
                    source["obsm/spatial"]=coordinates
                    source["X"]=matrix[ordering]
                return {"id":mode,"type":kind,"matrix_file":path.name,"matrix_key":"X","position_ids":"obs/_index",
                        "sha256":hashlib.sha256(path.read_bytes()).hexdigest(),
                        "input_state":"count_like_before_total_log" if kind=="rna" else "adt_input_before_clr",
                        "preprocessing":"total_log1p" if kind=="rna" else "clr",
                        "coordinates":{"kind":"matrix","key":"obsm/spatial","axes":[0,1],"offset":[0,0]}}

            alpha=save("Transcript","rna",list(range(12)))
            beta=save("Tags","protein",list(range(11,-1,-1)))
            bad=save("Mismatch","protein",list(range(12)),wrong_id=True)
            shifted=save("Shifted","protein",list(range(12)),wrong_coordinate=True)
            unsupported={**beta,"id":"Chromatin","type":"metabolomics"}
            entries={"single":[alpha],"paired":[alpha,beta],"unpaired":[alpha,bad],
                     "misplaced":[alpha,shifted],"future":[alpha,beta,unsupported]}
            synthetic={key:{"modalities":items,"name":[key,key],"browse_file":"synthetic.json",
                            "release_doi":"synthetic unit test","reference_labels":False} for key,items in entries.items()}
            facts={key:{"dimensions":{m["id"]:3 for m in items},"count":12} for key,items in entries.items()}
            with patch.dict(SPECS,synthetic),patch.dict(FACTS,facts),patch.object(datasets,"PUBLIC",root):
                pair=source_key("paired",root)
                self.assertEqual(configuration("clustering",ClusterRequest(dataset="single"))["modality"],"Transcript")
                self.assertEqual(configuration("compare",CompareRequest(dataset="single"))["views"],["Transcript"])
                self.assertEqual(configuration("compare",CompareRequest(dataset="paired"))["views"],["Transcript","Tags","Fusion"])
                self.assertEqual(load_modality(pair,"Tags").ids,tuple(ids))
                np.testing.assert_array_equal(load_modality(pair,"Tags").matrix.toarray(),matrix)
                self.assertEqual(analysis.prepare(pair,"Transcript").ids,tuple(ids))
                for key,mode in [("unpaired","Mismatch"),("misplaced","Shifted")]:
                    with self.assertRaises(AnalysisError) as failure:
                        load_modality(source_key(key,root),mode)
                    self.assertEqual(failure.exception.code,"position_mismatch")
                with self.assertRaises(AnalysisError) as failure:
                    configuration("clustering",ClusterRequest(dataset="future",modality="Chromatin"))
                self.assertEqual(failure.exception.code,"unsupported_modality")
                accepted=configuration("clustering",ClusterRequest(
                    dataset="future",modality="Fusion",weights={"Transcript":2,"Tags":3,"Chromatin":0}))
                self.assertAlmostEqual(accepted["weights"]["Tags"],.6)
                self.assertEqual(datasets.metadata("future",root)["modalities"]["Chromatin"]["status"],"unsupported")


if __name__=="__main__":
    unittest.main(verbosity=2)

