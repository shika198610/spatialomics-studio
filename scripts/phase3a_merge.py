"""Combine independently executed slices after verifying matching run provenance."""
import argparse
import json
from pathlib import Path
from shutil import copyfile

from scripts.phase3a_run import digest, dump, table


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runs",type=Path)
    parser.add_argument("--output",type=Path,default=Path("docs/experiments/phase3a"))
    args=parser.parse_args()
    frozen=json.loads((args.runs/"hln"/"manifest.json").read_text(encoding="utf8"))
    manifests, results = {}, {}
    for name in frozen["datasets"]:
        folder=args.runs/name
        manifest=json.loads((folder/"manifest.json").read_text(encoding="utf8"))
        for field in ("protocol","runner","engine","versions","checkpoint","parent_head"):
            if manifest[field]!=frozen[field]:
                raise ValueError(f"Run provenance differs: {name}, {field}")
        current, base=manifest["datasets"][name],frozen["datasets"][name]
        for field in ("count","dimensions","spatial_version","position_ids_sha256"):
            if current[field]!=base[field]:
                raise ValueError(f"Source provenance differs: {name}, {field}")
        if any(current["sources"][i]["sha256"]!=meta["sha256"] for i,meta in base["sources"].items()):
            raise ValueError(f"Source hashes differ: {name}")
        for source in current["sources"].values():
            if not source.get("aligned"):
                raise ValueError(f"Source alignment is unverified: {name}")
        manifests[name]=current
        results[name]=json.loads((folder/f"{name}-result.json").read_text(encoding="utf8"))
    frozen["datasets"]=manifests
    args.output.mkdir(parents=True,exist_ok=True)
    dump(args.output/"manifest.json",frozen)
    hashes={}
    for name in manifests:
        for stem in ("labels.csv.gz","jaccard.csv.gz","silhouette-sample.csv","local-nodes.csv","local-edges.csv","result.json"):
            filename=f"{name}-{stem}"
            copyfile(args.runs/name/filename,args.output/filename)
            hashes[filename]=digest(args.output/filename)
    for name in ("metrics","comparisons","neighborhood"):
        rows=[entry for result in results.values() for entry in result[name]]
        fields=list(dict.fromkeys(field for row in rows for field in row))
        table(args.output/f"{name}.csv",fields,([row.get(field) for field in fields] for row in rows))
        hashes[f"{name}.csv"]=digest(args.output/f"{name}.csv")
    dump(args.output/"result-sha256.json",hashes)


if __name__ == "__main__":
    main()
