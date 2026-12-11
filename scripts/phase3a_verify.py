"""Verify the generated Phase 3A artifacts and audit available label candidates."""
import argparse
import csv
import gzip
import json
from urllib.request import Request, urlopen

import h5py
import numpy as np
from sklearn.metrics import adjusted_rand_score, normalized_mutual_info_score

from backend.datasets import positions, source_key
from backend.registry import BASE, RAW, modalities
from scripts.phase3a_run import digest, dump


OUT = BASE / "docs/experiments/phase3a"


def read(path):
    reader = gzip.open if path.suffix == ".gz" else open
    with reader(path, "rt", encoding="utf8", newline="") as stream:
        return list(csv.DictReader(stream))


def audits(manifest):
    result = {}
    for name in manifest["datasets"]:
        result[name] = {"status":"no_verified_external_labels","observation_fields":{}}
        for modality, desc in modalities(name).items():
            obs = desc["position_ids"].rsplit("/", 1)[0]
            with h5py.File(RAW / desc["matrix_file"], "r") as source:
                result[name]["observation_fields"][modality] = sorted(source[obs].keys())
    hln = RAW/"GT_labels.txt"
    if hln.is_file():
        tokens = hln.read_text(encoding="utf8").split()
        result["hln"]["released_candidate"] = {
            "sha256":digest(hln),"rows":len(tokens),"classes":len(set(tokens)),
            "ids_present":False,"status":"no_verified_mapping_from_number_only_file"}
    ucsc = BASE/".qa/ucsc-meta.tsv"
    if ucsc.is_file():
        with ucsc.open(encoding="utf8",newline="") as stream:
            header, *rows = csv.reader(stream, delimiter="\t")
        observed = [r[0] for r in rows]
        expected = set(positions(source_key("brain-atac")).ids)
        result["brain-atac"]["ucsc_candidate"] = {
            "url":"https://cells.ucsc.edu/brain-spatial-omics/p22-atac/meta.tsv",
            "sha256":digest(ucsc),"fields":header[1:],"rows":len(observed),
            "matched_id_count":len(set(observed)&expected),"exact_id_set_match":set(observed)==expected,
            "status":"predicted_clusters_only"}
    return result


def check_slice(name, dataset):
    source = positions(source_key(name))
    partition = read(OUT/f"{name}-labels.csv.gz")
    neighborhood = read(OUT/f"{name}-jaccard.csv.gz")
    assert [row["position_id"] for row in partition]==list(source.ids)
    assert [row["position_id"] for row in neighborhood]==list(source.ids)
    assert np.array_equal(np.asarray([[float(row["x"]),float(row["y"])] for row in neighborhood]),source.xy)
    result = json.loads((OUT/f"{name}-result.json").read_text(encoding="utf8"))
    labels = {r["run"]:np.asarray([int(row[r["run"]]) for row in partition])
              for r in result["metrics"] if r["status"]=="ok"}
    for config in result["metrics"]:
        if config["run"] in labels:
            assert len(np.unique(labels[config["run"]]))==config["clusters"]
    for record in result["comparisons"]:
        a,b = (labels[record[field]] for field in ("run_a","run_b"))
        assert np.isclose(adjusted_rand_score(a,b),record["ari"])
        assert np.isclose(normalized_mutual_info_score(a,b,average_method="arithmetic"),record["nmi"])
    for record in result["neighborhood"]:
        field=f'{record["graph_a"]}:{record["graph_b"]}:k{record["k"]}'
        values=np.asarray([float(row[field]) for row in neighborhood])
        assert np.all((0<=values)&(values<=1))
        assert np.isclose(values.mean(),record["mean"])
        assert np.isclose(np.mean(values==0),record["zero_share"])
    local_nodes = read(OUT/f"{name}-local-nodes.csv")
    ids = {row["position_id"] for row in local_nodes}
    assert ids.issubset(set(source.ids)) and len(ids)==len(local_nodes)
    local_edges = read(OUT/f"{name}-local-edges.csv")
    assert len({(r["source_id"],r["target_id"]) for r in local_edges})==len(local_edges)
    for edge in local_edges:
        assert edge["source_id"] in ids and edge["target_id"] in ids and edge["source_id"]!=edge["target_id"]
        assert (bool(edge["distance_a"]),bool(edge["distance_b"]))=={
            "shared":(True,True),"spatial_only":(True,False),"assay_only":(False,True)}[edge["membership"]]
    assert dataset["count"]==len(source.ids)
    assert all(v["aligned"] for v in dataset["sources"].values())
    return {"positions":len(source.ids),"valid_partitions":len(labels),"jaccard_configurations":len(result["neighborhood"]),
            "local_nodes":len(ids),"local_directed_edges":len(local_edges)}


def api_example(base):
    def post(endpoint, body):
        request=Request(base+"/api/"+endpoint,json.dumps(body).encode(),{"Content-Type":"application/json"})
        with urlopen(request,timeout=160) as response:
            return json.load(response)

    result=post("clustering",{"dataset":"hln","modality":"Fusion","weights":{"RNA":.5,"Protein":.5},
                              "algorithm":"kmeans","clusters":6,"seed":42,"k":12})
    labels=read(OUT/"hln-labels.csv.gz")
    assert result["positions"]==[r["position_id"] for r in labels]
    assert result["labels"]==[int(r["w50-kmeans-c6-s42"]) for r in labels]
    scores=read(OUT/"hln-jaccard.csv.gz")
    left,right=(post("graph",{"dataset":"hln","modality":mode,"k":12}) for mode in ("Spatial","Protein"))
    assert left["positions"]==right["positions"]==result["positions"]
    for row,a,b in zip(scores,left["neighbors"],right["neighbors"],strict=True):
        assert np.isclose(float(row["spatial:m2:k12"]),len(set(a)&set(b))/len(set(a)|set(b)),atol=1e-12,rtol=0)
    feature_results={}
    for mode in ("RNA","Protein"):
        summary=post("features",{"dataset":"hln","modality":mode,"limit":10,"labels":result["labels"],
                                 "position_ids":result["positions"],"groups":6,"cluster":0})
        feature_results[mode]={field:summary[field] for field in ("features","source_features","eligible_features")}
    dump(OUT/"hln-api-example.json",{
        "configuration":result["configuration"],"engine_revision":result["engine_revision"],
        "identical_position_ids":len(labels),"identical_fusion_kmeans_labels":len(labels),
        "independently_rebuilt_jaccard_scores":len(scores),"source_features":feature_results})


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api",help="Optional local FastAPI base URL to verify the HLN example")
    args=parser.parse_args()
    manifest=json.loads((OUT/"manifest.json").read_text(encoding="utf8"))
    result={"checks":{name:check_slice(name,dataset) for name,dataset in manifest["datasets"].items()},
            "reference_labels":audits(manifest)}
    dump(OUT/"verification.json",result)
    print(json.dumps(result["checks"],indent=2))
    if args.api:
        api_example(args.api.rstrip("/"))


if __name__=="__main__":
    main()
