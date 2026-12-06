"""Register or retire local H5AD files without copying them into public assets."""
import argparse
import json
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory
from uuid import uuid4

import h5py

from backend.adapters import adapter_for
from backend.browse import build_browse, digest, write_json
from backend.preview import generate_preview
from backend.registry import AnalysisError, RAW, local_directory
from backend.task_status import stage, steps, step_done

MAX_FILE = 512 * 1024**2
POLICIES = {
    ("rna", "count_like_before_total_log"): "total_log1p",
    ("protein", "adt_input_before_clr"): "clr",
    ("protein", "published_adt_unknown_normalization"): "published_x",
    ("atac", "peak_counts_before_tfidf"): "tfidf_lsi",
    ("histone", "histone_peak_counts"): "depth_log_peak_svd",
}


def safe_h5ad(path):
    if path.suffix.lower() != ".h5ad" or not path.is_file() or not h5py.is_hdf5(path):
        raise ValueError("Supply a standalone H5AD file.")
    if not 0 < path.stat().st_size <= MAX_FILE:
        raise ValueError("A local file must be at most 512 MiB.")
    with h5py.File(path, "r") as file:
        def inspect_link(name, link):
            if not isinstance(link, h5py.HardLink):
                return "H5AD links must be internal hard links."

        def inspect_dataset(name, item):
            if isinstance(item, h5py.Dataset):
                filters = item.id.get_create_plist()
                if item.is_virtual or item.external or any(filters.get_filter(i)[0] not in {1, 2, 3, 4, 5, 6, 32000}
                                                            for i in range(filters.get_nfilters())):
                    return "External storage, virtual datasets and custom compression are unsupported."

        problem = file.visititems_links(inspect_link) or file.visititems(inspect_dataset)
        if problem:
            raise ValueError(problem)
        if file.attrs.get("encoding-type") not in (None, "anndata"):
            raise ValueError("The container is not a standalone AnnData object.")
        x = file["X"]
        shape = x.shape if isinstance(x, h5py.Dataset) else x.attrs["shape"]
        if len(shape) != 2 or not 31 <= shape[0] <= 15_000 or not 2 <= shape[1] <= 300_000:
            raise ValueError("Supported dimensions are 31–15,000 rows and 2–300,000 features.")
        cells = x.size if isinstance(x, h5py.Dataset) else x["data"].size
        if cells > 25_000_000:
            raise ValueError("The stored matrix exceeds 25 million entries.")
        index = file["obs"].attrs.get("_index", "_index")
    return f"obs/{index}"


def translation(value, fallback):
    if value is None:
        return fallback
    if isinstance(value, str):
        value = [value, value]
    if not isinstance(value, list) or len(value) != 2 or not all(isinstance(s,str) and 0 < len(s.strip()) <= 100 for s in value):
        raise ValueError("Names must use one string or a two-string English/Chinese list.")
    return value


def register(manifest_path, root=RAW):
    body = json.loads(manifest_path.read_text(encoding="utf8"))
    paths = [(manifest_path.parent/item["file"]).resolve(strict=True) for item in body["modalities"]]
    return register_payload(body, paths, root)


def register_payload(body, paths, root=RAW):
    key = body["id"]
    target = local_directory(root, key)
    if target.exists():
        raise ValueError("This local ID already exists. Import under another ID or retire it first.")
    items = body["modalities"]
    names = [m["id"] for m in items]
    if not 1 <= len(items) <= 6 or len(set(names)) != len(names) or any(
            not re.fullmatch(r"[A-Za-z][A-Za-z0-9-]{0,23}", name) or name in {"Spatial", "Fusion"} for name in names):
        raise ValueError("Declare one to six distinct modality IDs. Spatial and Fusion are reserved.")
    target.parent.mkdir(parents=True, exist_ok=True)
    steps(len(items)+3)
    with TemporaryDirectory(prefix="staging-", dir=target.parent) as temp:
        staging = Path(temp)/key
        staging.mkdir()
        descriptors, sizes = [], 0
        for i, item in enumerate(items):
            stage("validating_file",item["id"])
            kind, state = item["type"], item["input_state"]
            adapter_for(kind)
            preprocessing = POLICIES.get((kind, state))
            if not preprocessing:
                raise ValueError(f"Unsupported input state for {kind}: {state}")
            source = paths[i]
            safe_h5ad(source)
            sizes += source.stat().st_size
            if sizes > MAX_FILE:
                raise ValueError("All files for one import must total at most 512 MiB.")
            filename = f"modality-{i}.h5ad"
            path = staging/filename
            shutil.copyfile(source, path)
            id_key = safe_h5ad(path)
            coord = item.get("coordinates", {"kind": "matrix", "key": "obsm/spatial", "axes": [0, 1], "offset": [0, 0]})
            if coord.get("kind") not in {"matrix", "columns"}:
                raise ValueError("Coordinates must be a two-axis matrix or two numeric columns.")
            # User-provided coordinate offsets or transforms are outside the strict-pairing import.
            coord = {**coord, "offset": [0, 0]}
            descriptor = {"id": item["id"], "type": kind, "input_state": state, "preprocessing": preprocessing,
                                "matrix_file": filename, "position_ids": item.get("position_ids", id_key), "matrix_key": "X",
                                "sha256": digest(path), "coordinates": coord}
            if kind == "histone":
                descriptor.update(mark=item["mark"], name=[item["mark"], item["mark"]])
            descriptors.append(descriptor)
            step_done()
        stage("aligning")
        payload, facts, _ = build_browse(descriptors, staging)
        step_done()
        stage("preview")
        preview = generate_preview(payload,descriptors[0],staging/"preview.png")
        step_done()
        for descriptor in descriptors:
            descriptor["matrix_file"] = f"local/{key}/{descriptor['matrix_file']}"
        entry = {"name": translation(body["name"], [key,key]),
                 "tissue": translation(body.get("tissue"), ["Local tissue", "本地组织"]),
                 "assay": translation(body.get("assay"), ["Imported H5AD", "导入 H5AD"])[0],
                 "credit": "", "release_doi": "", "license": "", "paper": "", "local": True,
                 "reference_labels": False, "reference": ["No verified reference labels", "无已验证参考标签"],
                 "browse_file": f"local/{key}/browse.json", "modalities": descriptors,
                 "preview":preview}
        if body.get("species"):
            entry["species"] = translation(body["species"], ["Unknown", "未注明"])
        stage("registering")
        write_json(staging/"browse.json", payload)
        write_json(staging/"registration.json", {"dataset": entry, "facts": facts}, pretty=True)
        staging.rename(target)
        step_done()
    return facts


def retire(key, root=RAW):
    path = local_directory(root, key)
    if not (path/"registration.json").is_file():
        raise ValueError("No local dataset with this ID is registered.")
    archive = path.with_name(f"retired-{key}-{uuid4().hex[:8]}")
    path.rename(archive)
    return archive


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("add").add_argument("manifest", type=Path)
    actions.add_parser("retire").add_argument("id")
    args = parser.parse_args()
    try:
        if args.action == "add":
            result = register(args.manifest)
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print(retire(args.id))
    except (AnalysisError, KeyError, ValueError, OSError, TypeError, IndexError) as error:
        parser.exit(1, f"Import rejected: {error}\n")
    print("Restart the local backend and reload the browser to refresh the catalog.")


if __name__ == "__main__":
    main()
