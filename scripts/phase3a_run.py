"""Run the frozen Phase 3A protocol using the production analysis functions."""
import argparse
import csv
import gzip
import hashlib
import io
import itertools
import json
import multiprocessing as mp
import platform
import subprocess
from importlib.metadata import version
from pathlib import Path
from time import perf_counter

import numpy as np
from sklearn.metrics import (
    adjusted_rand_score, calinski_harabasz_score, davies_bouldin_score,
    normalized_mutual_info_score, silhouette_score,
)
from sklearn.metrics.pairwise import euclidean_distances
from threadpoolctl import threadpool_limits

from backend import analysis
from backend.datasets import load_modality, positions, source_key, spatial_version
from backend.registry import AnalysisError, BASE, FACTS, PUBLIC, RAW, SPECS, modalities


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def dump(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf8")


def table(path, columns, rows):
    if path.suffix == ".gz":
        with path.open("wb") as stream, gzip.GzipFile(fileobj=stream, mode="wb", mtime=0, filename="") as zipped:
            with io.TextIOWrapper(zipped, encoding="utf8", newline="") as output:
                writer = csv.writer(output)
                writer.writerow(columns)
                writer.writerows(rows)
    else:
        with path.open("w", encoding="utf8", newline="") as output:
            writer = csv.writer(output)
            writer.writerow(columns)
            writer.writerows(rows)


def git(*args):
    return subprocess.check_output(["git", "-c", f"safe.directory={BASE.as_posix()}", *args],
                                   cwd=BASE, text=True, stderr=subprocess.DEVNULL).strip()


def ledger(protocol):
    tag = protocol["baseline"]
    try:
        commit = git("rev-parse", f"{tag}^{{commit}}")
        if git("diff", "--name-only", tag, "--", "backend", "src/dataset-registry.json", "src/dataset-facts.json", "public/data"):
            raise RuntimeError("Scientific inputs or engine differ from the checkpoint.")
    except subprocess.CalledProcessError:
        commit = None
    frozen = {"checkpoint": commit, "checkpoint_tag": tag,
              "parent_head": git("rev-parse", "HEAD"), "protocol": digest(BASE / "docs/experiments/phase3a-protocol.json"),
              "runner": digest(Path(__file__)),
              "python": platform.python_version(), "system": platform.platform(),
              "versions": {name: version(name) for name in ("numpy", "scipy", "scikit-learn", "h5py", "umap-learn", "numba", "threadpoolctl")},
              "engine": {str(p.relative_to(BASE).as_posix()): digest(p) for p in sorted((BASE / "backend").glob("*.py"))},
              "datasets": {}}
    for name in protocol["datasets"]:
        key = source_key(name)
        pos = positions(key)
        entry = SPECS[name]
        sources = {}
        for modality, desc in modalities(name).items():
            path = RAW / desc["matrix_file"]
            sha = digest(path)
            if sha != desc["sha256"]:
                raise ValueError(f"Registered and observed source hashes differ: {name}/{modality}")
            sources[modality] = {"path": path.relative_to(BASE).as_posix(), "matrix": desc["matrix_key"],
                                 "sha256": sha, "bytes": path.stat().st_size, "input_state": desc["input_state"]}
        frozen["datasets"][name] = {
            "name": entry["name"][0], "tissue": entry["tissue"][0], "source_doi": entry["release_doi"],
            "license": entry["license"], "count": len(pos.ids), "dimensions": FACTS[name]["dimensions"],
            "spatial_version": spatial_version(key), "browse_file": (PUBLIC / entry["browse_file"]).relative_to(BASE).as_posix(),
            "position_ids_sha256": hashlib.sha256(json.dumps(pos.ids, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest(),
            "registry_reference_labels_verified": bool(entry["reference_labels"]), "sources": sources,
        }
    return frozen


def configurations(protocol):
    primary = protocol["primary"]
    seed, count, k = primary["seed"], primary["clusters"], primary["spectral_k"]
    choices = ["m1", "m2", "w50"]
    trials = {}

    def add(input_name, method, count, seed, k, purpose):
        trials.setdefault((input_name, method, count, seed, k if method == "spectral" else None), set()).add(purpose)

    for name, method in itertools.product(choices, ("kmeans", "spectral")):
        add(name, method, count, seed, k, "primary")
        for value in protocol["stability_seeds"]:
            add(name, method, count, value, k, "seed")
        for value in protocol["sensitivity"]["clusters"]:
            add(name, method, value, seed, k, "clusters")
    for weight, method in itertools.product(protocol["sensitivity"]["first_modality_weights"], ("kmeans", "spectral")):
        add(f"w{round(weight * 100)}", method, count, seed, k, "weight")
    for name, value in itertools.product(choices, protocol["sensitivity"]["spectral_k"]):
        add(name, "spectral", count, seed, value, "spectral_k")
    return trials


def agreement(left, right):
    # Outgoing sets have exactly K distinct positions. Compare verified same-order rows.
    if left.shape != right.shape:
        raise ValueError("Neighborhood maps must use matching rows and K.")
    shared = (left[:, :, None] == right[:, None, :]).any(axis=2).sum(axis=1)
    union = left.shape[1] * 2 - shared
    return np.divide(shared, union, out=np.full(len(left), np.nan), where=union != 0)


def ids_and_representations(name, frozen):
    key = source_key(name)
    pos = positions(key)
    names = tuple(modalities(name))
    if len(names) != 2:
        raise ValueError(f"The frozen factorial design requires two modalities: {name}")
    for modality in names:
        source = load_modality(key, modality)
        if source.ids != pos.ids or not np.array_equal(source.coordinates, pos.xy):
            raise ValueError(f"Unexpected mismatch after source alignment: {name}/{modality}")
        frozen["sources"][modality].update(aligned=True, nnz=int(source.matrix.count_nonzero())
                                           if hasattr(source.matrix, "count_nonzero") else int(np.count_nonzero(source.matrix)))
    first, other = names
    representations = {"m1": (first, ()), "m2": (other, ())}
    for p in (0, 25, 50, 75, 100):
        representations[f"w{p}"] = ("Fusion", analysis.normalize_weights(names, {first:p, other:100-p}))
    return key, pos, names, representations


def spectral_worker(link, key, threads):
    try:
        with threadpool_limits(limits=threads):
            while True:
                config = link.recv()
                try:
                    link.send((*analysis.cluster(key, *config), None))
                except AnalysisError as exc:
                    link.send((None, [], None, f"{exc.code}: {exc}"))
    except (EOFError, ConnectionError):
        pass
    finally:
        link.close()


class SpectralRunner:
    """Give exploratory spectral jobs a bounded budget without changing production algorithms."""

    def __init__(self, key, threads, timeout):
        self.key, self.threads, self.timeout = key, threads, timeout
        self.process = self.link = None

    def solve(self, config):
        if self.process is None:
            runtime = mp.get_context("spawn")
            self.link, child = runtime.Pipe()
            self.process = runtime.Process(target=spectral_worker, args=(child, self.key, self.threads), daemon=True)
            self.process.start()
            child.close()
        self.link.send(config)
        if self.link.poll(self.timeout):
            try:
                return self.link.recv()
            except EOFError as exc:
                raise RuntimeError("The spectral process stopped without a result.") from exc
        self.close()
        return None, [], None, f"timeout: spectral result exceeded {self.timeout} seconds"

    def close(self):
        if self.process is not None:
            self.link.close()
            self.process.join(timeout=.25)
            if self.process.is_alive():
                self.process.terminate()
                self.process.join()
            self.process.close()
            self.process = self.link = None


def run_slice(name, protocol, frozen, out):
    started = perf_counter()
    key, pos, names, representations = ids_and_representations(name, frozen)
    reference = analysis.representation(key, *representations["w50"])
    sample_config = protocol["silhouette_sample"]
    sample = np.sort(np.random.default_rng(sample_config["seed"]).choice(
        len(pos.ids), min(len(pos.ids), sample_config["maximum"]), replace=False))
    distance = euclidean_distances(reference[sample])
    np.fill_diagonal(distance, 0)
    spatial = analysis.graph(key, "Spatial", (), protocol["spatial_coherence_k"]).neighbors
    metrics, records, partitions = [], {}, {}
    worker = SpectralRunner(key, protocol["threads"], protocol["spectral_timeout_seconds"])
    for (input_name, method, count, seed, k), purposes in configurations(protocol).items():
        requested = representations[input_name]
        modality, weights = analysis.canonical_representation(*requested)
        actual_k = k if k is not None else protocol["primary"]["spectral_k"]
        key_tuple = (modality, weights, method, count, seed, actual_k)
        run = f"{input_name}-{method}-c{count}-s{seed}" + (f"-k{k}" if k else "")
        row = {"dataset": name, "run": run, "input": input_name, "modality": modality, "algorithm": method,
               "clusters": count, "seed": seed, "graph_k": k, "purpose": "|".join(sorted(purposes)),
               "weight_m1": 1 if input_name == "m1" else 0 if input_name == "m2" else int(input_name[1:])/100}
        if key_tuple not in records:
            before = perf_counter()
            if method == "spectral":
                labels, notes, spectral, error = worker.solve(key_tuple)
            else:
                try:
                    labels, notes, spectral = analysis.cluster(key, *key_tuple)
                    error = None
                except AnalysisError as exc:
                    labels, notes, spectral, error = None, [], None, f"{exc.code}: {exc}"
            records[key_tuple] = (labels, notes, spectral, perf_counter()-before, error)
            print(f"{name}/{run}: {records[key_tuple][3]:.2f}s {error or 'ok'}",flush=True)
        labels, notes, spectral, seconds, error = records[key_tuple]
        row.update(status="skipped" if error else "ok", reason=error, notes="|".join(notes), compute_seconds=seconds,
                   graph_components=(spectral or {}).get("components"))
        if labels is not None:
            partitions[run] = labels
            sample_labels = labels[sample]
            frequency = np.bincount(labels)
            probability = np.sum(frequency*(frequency-1))/(len(labels)*(len(labels)-1))
            coherence = float(np.mean(labels[spatial] == labels[:, None]))
            row.update(silhouette=float(silhouette_score(distance, sample_labels, metric="precomputed"))
                       if 1<len(np.unique(sample_labels))<len(sample) else None,
                       davies_bouldin=float(davies_bouldin_score(reference, labels)),
                       calinski_harabasz=float(calinski_harabasz_score(reference, labels)),
                       minimum_cluster=int(frequency.min()), spatial_same=coherence, spatial_null=float(probability),
                       spatial_excess=coherence-float(probability))
        metrics.append(row)
    worker.close()
    comparison = []
    for a, b in itertools.combinations(metrics, 2):
        if a["run"] not in partitions or b["run"] not in partitions:
            continue
        shared = set(a["purpose"].split("|")) & set(b["purpose"].split("|"))
        if "primary" in shared:
            kind = "predicted_primary"
        elif "seed" in shared and (a["input"],a["algorithm"],a["graph_k"]) == (b["input"],b["algorithm"],b["graph_k"]):
            kind = "seed_stability"
        elif "weight" in shared and a["algorithm"] == b["algorithm"]:
            kind = "weight_sensitivity"
        else:
            continue
        left, right = partitions[a["run"]], partitions[b["run"]]
        comparison.append({"dataset":name,"kind":kind,"run_a":a["run"],"run_b":b["run"],"positions":len(left),
                           "ari":adjusted_rand_score(left,right),"nmi":normalized_mutual_info_score(left,right,average_method="arithmetic")})
    table(out/f"{name}-labels.csv.gz", ["position_id","x","y",*partitions],
          ([position,*point,*(values[i] for values in partitions.values())] for i,(position,point) in enumerate(zip(pos.ids,pos.xy))))
    table(out/f"{name}-silhouette-sample.csv", ["position_id"], ([pos.ids[i]] for i in sample))
    neighborhood, columns = [], {}
    graphs = {"spatial": ("Spatial",()), **{mode: representations[mode] for mode in ("m1","m2","w50")}}
    for near in protocol["jaccard_k"]:
        layers = {mode:analysis.graph(key,*pair,near).neighbors for mode,pair in graphs.items()}
        for (mode_a, left),(mode_b, right) in itertools.combinations(layers.items(),2):
            scores = agreement(left,right)
            columns[f"{mode_a}:{mode_b}:k{near}"] = scores
            quantiles = np.quantile(scores,[0,.25,.5,.75,.9,1])
            neighborhood.append({"dataset":name,"graph_a":mode_a,"graph_b":mode_b,"k":near,"positions":len(scores),
                                 "zero_share":float(np.mean(scores==0)),"mean":float(scores.mean()),
                                 **{id_:float(v) for id_,v in zip(("min","q25","median","q75","p90","max"),quantiles)}})
    table(out/f"{name}-jaccard.csv.gz", ["position_id","x","y",*columns],
          ([position,*point,*(values[i] for values in columns.values())] for i,(position,point) in enumerate(zip(pos.ids,pos.xy))))
    center = int(np.argmin(np.sum((pos.xy-pos.xy.mean(axis=0))**2,axis=1)))
    near = protocol["primary"]["spectral_k"]
    gl, gr = [analysis.graph(key,*pair,near) for pair in (graphs["spatial"],graphs["m2"])]
    nodes = {center,*gl.neighbors[center],*gr.neighbors[center]}
    def induced(graph):
        return {(i,int(j)):float(d) for i in nodes for j,d in zip(graph.neighbors[i],graph.distances[i]) if j in nodes}
    left,right = induced(gl),induced(gr)
    table(out/f"{name}-local-edges.csv",["source_id","target_id","membership","distance_a","distance_b"],
          ([pos.ids[i],pos.ids[j],"shared" if e in left and e in right else "spatial_only" if e in left else "assay_only",
            left.get(e),right.get(e)] for e in sorted(left.keys()|right.keys()) for i,j in [e]))
    table(out/f"{name}-local-nodes.csv",["position_id","x","y","center"],
          ([pos.ids[i],*pos.xy[i],i==center] for i in sorted(nodes)))
    report = {"dataset":name,"modalities":names,"seconds":perf_counter()-started,
              "primary_success":sum(r["status"]=="ok" and "primary" in r["purpose"] for r in metrics),
              "local_center":pos.ids[center],"metrics":metrics,"comparisons":comparison,"neighborhood":neighborhood,
              "prepared":{m:analysis.prepare(key,m).record for m in names}}
    dump(out/f"{name}-result.json",report)
    print(f"{name}: {len(pos.ids)} positions, {len(partitions)}/{len(metrics)} successful, {report['seconds']:.1f}s",flush=True)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", action="append")
    parser.add_argument("--output", type=Path, default=BASE/"docs/experiments/phase3a")
    parser.add_argument("--freeze-only", action="store_true")
    args = parser.parse_args()
    protocol = json.loads((BASE/"docs/experiments/phase3a-protocol.json").read_text(encoding="utf8"))
    args.output.mkdir(parents=True, exist_ok=True)
    frozen = ledger(protocol)
    dump(args.output/"manifest.json",frozen)
    if args.freeze_only:
        return
    with threadpool_limits(limits=protocol["threads"]):
        results = [run_slice(name, protocol, frozen["datasets"][name], args.output)
                   for name in (args.dataset or protocol["datasets"])]
    dump(args.output/"manifest.json",frozen)
    for name in ("metrics","comparisons","neighborhood"):
        rows = [row for result in results for row in result[name]]
        fields = list(dict.fromkeys(field for row in rows for field in row))
        table(args.output/f"{name}.csv",fields,([row.get(field) for field in fields] for row in rows))


if __name__ == "__main__":
    main()
