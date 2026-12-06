"""Exercise real Phase 2C endpoints and retain reproducible CPU measurements."""
import argparse
import json
import math
from pathlib import Path
from time import perf_counter
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
EXPECTED = {"brain-atac": (9215, "ATAC", 22803, 70152),
            "brain-h3k27ac": (9370, "H3K27ac", 23342, 49615),
            "brain-h3k4me3": (9548, "H3K4me3", 22683, 46285)}


def run(base, datasets, save):
    output = {}

    def call(operation, params):
        start = perf_counter()
        with urlopen(Request(f"{base}/api/{operation}", data=json.dumps(params).encode(),
                             headers={"Content-Type": "application/json"}), timeout=240) as response:
            body = response.read()
        value = json.loads(body)
        return value, {"compute_ms": value["compute_ms"], "request_ms": value["request_ms"],
                       "wall_ms": round((perf_counter()-start)*1000, 2), "json_bytes": len(body), "cached": value["cached"]}

    for dataset in datasets:
        n, assay, genes, peaks = EXPECTED[dataset]
        shapes = {"RNA": genes, assay: peaks}
        browse = json.loads((ROOT / f"public/data/{dataset}.json").read_text(encoding="utf8"))
        assert len(browse["spots"]) == n and browse["dimensions"] == shapes
        positions = [row[0] for row in browse["spots"]]
        params = {"dataset": dataset}
        print(f"START {dataset}", flush=True)
        prep, prep_time = call("preprocess", params)
        assert prep["positions"] == positions and all(prep["audit"][m]["shape"] == [n, shapes[m]] for m in shapes)
        modes = ["RNA", assay, "Fusion"]
        result = {"positions": n, "sha256": prep["dataset_info"]["source_sha256"], "engine": prep["engine_revision"],
                  "prep": prep_time, "audit": prep["audit"], "graph": {}, "kmeans": {}, "spectral": {},
                  "representations": {m: {k: v for k, v in spec.items() if k not in {"feature_ids", "feature_names"}}
                                      for m, spec in prep["modalities"].items()}}
        graph_for_neighbors = {}
        for model in ["Spatial", *modes]:
            arguments = {**params, "modality": model, "k": 6}
            graph, timing = call("graph", arguments)
            repeat, warm = call("graph", arguments)
            assert repeat["neighbors"] == graph["neighbors"] and repeat["cached"]
            assert graph["positions"] == positions and graph["statistics"]["directed_edges"] == n*6
            assert len(graph["neighbors"]) == n and all(len(row) == 6 and i not in row for i, row in enumerate(graph["neighbors"]))
            graph_for_neighbors[model] = graph["neighbors"][0]
            result["graph"][model] = {"cold": timing, "warm": warm, "representation": graph["representation"],
                                       "statistics": graph["statistics"]}
        print(f"  graphs {dataset}", flush=True)
        a, b = map(set, (graph_for_neighbors["RNA"], graph_for_neighbors[assay]))
        result["difference"] = {"spot": positions[0], "shared": len(a&b), "only_rna": len(a-b),
                                "only_assay": len(b-a), "jaccard": len(a&b)/len(a|b)}
        labels = {}
        example = None
        for model in modes:
            grouping, build = call("clustering", {**params, "modality": model, "algorithm": "kmeans", "clusters": 8})
            assert grouping["positions"] == positions and sum(grouping["sizes"]) == n and len(grouping["sizes"]) == 8
            assert len(grouping["embedding"]) == n and all(len(v) == 2 and all(map(math.isfinite, v)) for v in grouping["embedding"])
            labels[model] = grouping["labels"]
            result["kmeans"][model] = {**build, "sizes": grouping["sizes"], "umap_ms": grouping["embedding_ms"]}
            if model != "Fusion":
                spectral, stat = call("clustering", {**params, "modality": model, "algorithm": "spectral", "clusters": 8, "k": 18})
                assert spectral["positions"] == positions and sum(spectral["sizes"]) == n and len(spectral["sizes"]) == 8
                result["spectral"][model] = {**stat, "sizes": spectral["sizes"], "graph": spectral["spectral"]}
            else:
                example = grouping
        comparison, measure = call("compare", {**params, "clusters": 8})
        assert comparison["positions"] == positions and [item["modality"] for item in comparison["results"]] == modes
        assert all(labels[item["modality"]] == item["labels"] for item in comparison["results"])
        result["compare"] = {**measure, "agreement": comparison["agreement"]}
        if dataset == "brain-atac":
            custom_arguments = {**params, "modality": "Fusion", "clusters": 8, "weights": {"RNA": 3, assay: 7}}
            custom, measure = call("clustering", custom_arguments)
            assert custom["configuration"]["weights"] == {"RNA": .3, assay: .7} and len(custom["embedding"]) == n
            only, _ = call("clustering", {**params, "modality": "Fusion", "clusters": 8, "weights": {assay: 1}})
            assert only["labels"] == labels[assay]
            result["custom_weights"] = {**measure, "weights": custom["configuration"]["weights"], "sizes": custom["sizes"]}
        output[dataset] = result
        if save:
            path = ROOT / "docs/experiments"
            path.mkdir(exist_ok=True)
            (path/f"{dataset}-fusion.json").write_text(json.dumps(example, separators=(",", ":")) + "\n", encoding="utf8")
            (path/"phase2c-benchmarks.json").write_text(json.dumps(output, indent=2) + "\n", encoding="utf8")
        print(f"PASS {dataset}: all graphs, each single modality K-means/spectral/UMAP, fusion, comparison, aligned positions", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--dataset", action="append", choices=tuple(EXPECTED))
    parser.add_argument("--save", action="store_true")
    args = parser.parse_args()
    run(args.url.rstrip("/"), args.dataset or list(EXPECTED), args.save)
