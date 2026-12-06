"""Exercise the real service and optionally retain Phase 2B evidence from its responses."""
import argparse
import json
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np

ROOT=Path(__file__).resolve().parents[1]


def run(base, save):
    def request(path, body=None, status=200):
        req=Request(base+"/api/"+path,json.dumps(body).encode() if body is not None else None,
                    {"Content-Type":"application/json"})
        try:
            with urlopen(req,timeout=180) as response:
                assert response.status==status, (path,response.status,status)
                return json.load(response)
        except HTTPError as error:
            assert error.code==status, (path,error.code,error.read())
            return json.load(error)

    assert request("health")["status"]=="ready"
    assert {"hln", "spleen", "thymus"} <= {item["dataset"] for item in request("datasets")}
    request("datasets/invalid/metadata",status=404)
    for path, body in [
        ("graph",{"dataset":"invalid"}),
        ("graph",{"dataset":"hln","k":2}),
        ("clustering",{"dataset":"hln","clusters":16}),
        ("clustering",{"dataset":"hln","modality":"Fusion","weights":{"RNA":-1}}),
        ("clustering",{"dataset":"hln","modality":"Fusion","weights":{"RNA":0,"Protein":0}}),
        ("clustering",{"dataset":"hln","modality":"Fusion","weights":{"ATAC":1}}),
        ("graph",{"dataset":"hln","modality":"ATAC"}),
        ("clustering",{"dataset":"hln","extra":True}),
    ]:
        request(path,body,status=404 if body["dataset"]=="invalid" else 422)

    timings={}
    evidence={}
    for dataset in ("hln","spleen","thymus"):
        browser=json.loads((ROOT/"public/data"/f"{dataset}.json").read_text(encoding="utf8"))
        ids=[row[0] for row in browser["spots"]]
        n=len(ids)
        times={}
        timings[dataset]=times
        metadata=request(f"datasets/{dataset}/metadata")
        assert metadata["ready"] and metadata["count"]==n and not metadata["reference_labels"]
        prep=request("preprocess",{"dataset":dataset})
        assert prep["positions"]==ids
        times["preprocess_ms"]=prep["compute_ms"]
        times["pca"]={m:{k:p[k] for k in ("method","selected_features","components","explained_fraction")}
                      for m,p in prep["modalities"].items()}
        times["audit"]=prep["audit"]
        if dataset=="hln":
            evidence["preprocess"]=prep
        times["graphs"]={}
        for modality in ("Spatial","RNA","Protein","Fusion"):
            body={"dataset":dataset,"modality":modality,"k":6}
            g=request("graph",body)
            neighbors=np.asarray(g["neighbors"])
            distances=np.asarray(g["distances"])
            assert g["positions"]==ids
            assert neighbors.shape==distances.shape==(n,6)
            assert np.all(neighbors!=np.arange(n)[:,None]) and np.all(np.diff(distances,axis=1)>=0)
            assert np.isfinite(distances).all() and g["statistics"]["directed_edges"]==n*6
            assert g["statistics"]["undirected_edges"]>=n*3
            if modality=="Spatial":
                xy=np.array([row[1:] for row in browser["spots"]])
                np.testing.assert_allclose(np.linalg.norm(xy[:,None,:]-xy[neighbors],axis=2),distances)
            again=request("graph",body)
            assert again["cached"] and again["neighbors"]==g["neighbors"]
            times["graphs"][modality]={"compute_ms":g["compute_ms"],"cached_request_ms":again["request_ms"],
                                     **g["statistics"]}
        times["clusters"]={}
        cluster_tests=[(mod,"kmeans") for mod in ("RNA","Protein","Fusion")]+[("RNA","spectral")]
        for modality, algorithm in cluster_tests:
            body={"dataset":dataset,"modality":modality,"algorithm":algorithm,"seed":42}
            result=request("clustering",body)
            assert result["positions"]==ids
            assert len(result["labels"])==n and len(result["sizes"])==6 and sum(result["sizes"])==n
            assert np.shape(result["embedding"])==(n,2) and np.isfinite(result["embedding"]).all()
            if algorithm=="spectral":
                assert result["spectral"]["affinity"]=="gaussian_max_union"
            times["clusters"][modality+"_"+algorithm]={k:result[k] for k in
                ("compute_ms","cluster_ms","embedding_ms","sizes","warnings","spectral")}
            if dataset=="hln" and modality=="Fusion" and algorithm=="kmeans":
                evidence["clustering"]=result
                repeated=request("clustering",body)
                assert repeated["cached"] and repeated["embedding"]==result["embedding"]
        result=request("compare",{"dataset":dataset})
        assert result["positions"]==ids and len(result["results"])==len(result["agreement"])==3
        assert all(sum(group["sizes"])==n for group in result["results"])
        times["compare_ms"]=result["compute_ms"]
        times["agreement"]=result["agreement"]
        subset=request("compare",{"dataset":dataset,"views":["Protein","Fusion"],"weights":{"RNA":3,"Protein":2}})
        assert [group["modality"] for group in subset["results"]]==["Protein","Fusion"]
        assert abs(subset["configuration"]["weights"]["RNA"]-.6)<1e-12
        print("PASS",dataset,n,"positions, four graphs, K-means in three modes, spectral, UMAP and compare",flush=True)
    if save:
        folder=ROOT/"docs/experiments"
        folder.mkdir(exist_ok=True)
        for name,result in (("phase2b-benchmarks",timings),("hln-fusion-kmeans",evidence)):
            (folder/f"{name}.json").write_text(json.dumps(result,separators=(",",":"),allow_nan=False)+"\n",encoding="utf8")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url",default="http://127.0.0.1:8000")
    parser.add_argument("--save",action="store_true")
    args=parser.parse_args()
    run(args.url.rstrip("/"),args.save)

