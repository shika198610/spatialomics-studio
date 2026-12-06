"""Validate the complete paired slice before exporting any browser features."""
from collections import Counter
import hashlib
import json
import os
from pathlib import Path

import h5py
import numpy as np

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "data" / "raw"
OUT = BASE / "public" / "data"
DIGESTS = {
    "adata_ADT.h5ad": "396aaf1466f522bfbe8dd14308aeb6033990252b77749e48977d3127c0c23af5",
    "adata_RNA.h5ad": "d9eab0cdf8cdefe6ed60943e178bf38ce43b0b09dade6e5da268be2db0308360",
    "GT_labels.txt": "3df1d6430fe515adff7f6d9842bd28646232ccaaf9a406548a9f97cb5f142b63",
}
MOUSE_DIGESTS = {
    "spleen": ("afce90ec192aa55767a11f6639f6876055c72c5d97961b7f65c85e2389298322",
               "76ab82fd830d421250bafeb704c3e686cc7ebdee3a854f10acb19bddd33a674a"),
    "thymus": ("1ab103ceac93a28f481a5e43ec2a6bb1b239cfd3ad2d957b9f954579d6580f19",
               "805f8d0100c2887c55e314800303b3939d8c9db2b0b3d19af458d4da3fa77a93"),
}
# RNA panel includes the antibody targets and familiar lymphoid/stromal markers.
MARKERS = "CD74 CD79A CD79B CD3D CD3G NKG7 GNLY LTB IL7R COL1A1 COL1A2 CXCL13 IGKC JCHAIN B2M HLA-DPB1 HLA-DQA1 MS4A1".split()


def read_coordinates(file, dataset):
    spatial = file["obsm/spatial"][:]
    if dataset != "thymus":
        return spatial
    # The released spatial rows are permuted relative to obs. The keyed obs
    # coordinate columns can be checked against the bin IDs and spatial set.
    obs = file["obs"]
    coords = np.column_stack((obs["x"][:], obs["y"][:]))
    bins = np.array([tuple(map(int, s.split("_"))) for s in obs["_index"].asstr()[:]])
    origins = np.unique(coords - 100 * bins, axis=0)
    if len(origins) != 1 or set(map(tuple, coords)) != set(map(tuple, spatial)):
        raise ValueError("Thymus bin IDs or coordinate set do not corroborate obs x/y")
    return coords


def read_modality(file, panel=None, dataset="hln"):
    obs = file["obs/_index"].asstr()[:].tolist()
    names = file["var/_index"].asstr()[:].tolist()
    ids = file["var/gene_ids"].asstr()[:].tolist() if "var/gene_ids" in file else names
    coords = read_coordinates(file, dataset)
    group = file["X"]
    sparse = isinstance(group, h5py.Group)
    shape = tuple(group.attrs["shape"]) if sparse else group.shape
    if len(set(obs)) != len(obs) or any(not s for s in obs) or not np.isfinite(coords).all():
        raise ValueError("Duplicate/empty spot ID or nonfinite coordinates")
    if coords.shape != (len(obs), 2) or len(np.unique(coords, axis=0)) != len(obs):
        raise ValueError("Invalid spatial geometry")
    if shape != (len(obs), len(names)) or (sparse and group.attrs["encoding-type"] != "csr_matrix"):
        raise ValueError("Unsupported matrix storage")
    values = group["data"][:] if sparse else group[:]
    if not np.isfinite(values).all() or (values < 0).any() or (values % 1 != 0).any():
        raise ValueError("Published X is expected to contain nonnegative integer-valued measurements")
    if sparse:
        cols, ptr = group["indices"][:], group["indptr"][:]
        if len(ptr) != len(obs)+1 or ptr[0] or ptr[-1] != len(values) or len(cols) != len(values) or (np.diff(ptr) < 0).any() or (cols < 0).any() or (cols >= len(names)).any():
            raise ValueError("Invalid CSR structure")
    repeats = Counter(names)
    keys = [s if repeats[s] == 1 else uid for s, uid in zip(names, ids)]
    if len(set(keys)) != len(keys) or any(not s for s in keys):
        raise ValueError("Ambiguous feature ID")
    selected = list(range(len(names)))
    if panel is not None:
        sums = np.bincount(cols, weights=values, minlength=len(names)) if sparse else values.sum(axis=0, dtype=np.float64)
        seeded = [i for i, name in enumerate(names) if name.upper() in panel]
        selected = list(dict.fromkeys(seeded + np.argsort(-sums, kind="stable").tolist()))[:64]
    if not sparse:
        out = values[:, selected].astype(np.int64)
        return obs, coords, len(names), {keys[j]: out[:, i] for i, j in enumerate(selected)}
    out = np.zeros((len(obs), len(selected)), dtype=np.int64)
    lookup = np.full(len(names), -1)
    lookup[selected] = np.arange(len(selected))
    for i in range(len(obs)):
        rg = slice(ptr[i], ptr[i+1])
        dest = lookup[cols[rg]]
        ok = dest >= 0
        np.add.at(out[i], dest[ok], values[rg][ok].astype(np.int64))
    return obs, coords, len(names), {keys[j]: out[:, i] for i, j in enumerate(selected)}


def prepare(dataset):
    names = ("adata_RNA.h5ad", "adata_ADT.h5ad")
    folder = RAW if dataset == "hln" else RAW / dataset
    digests = DIGESTS if dataset == "hln" else dict(zip(names, MOUSE_DIGESTS[dataset]))
    for name, digest in digests.items():
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Source digest mismatch: {name}")
    defaults = {
        "hln": {"RNA": "MS4A1", "Protein": "MS4A1"},
        "spleen": {"RNA": "Cd74", "Protein": "CD19"},
        "thymus": {"RNA": "Cd3d", "Protein": "Mouse-CD3"},
    }[dataset]
    with h5py.File(folder / names[1]) as protein, h5py.File(folder / names[0]) as rna:
        pid, pc, npf, pf = read_modality(protein, dataset=dataset)
        targets = {n.upper() for n in protein["var/_index"].asstr()[:]}
        panel = targets | set(MARKERS) | {defaults["RNA"].upper()}
        rid, rc, nrf, rf = read_modality(rna, panel, dataset)
    if set(rid) != set(pid):
        raise ValueError("Barcode sets differ")
    index = {key:i for i,key in enumerate(pid)}
    order = [index[key] for key in rid]
    # Both coordinate columns follow the same, independently verified bin grid.
    # RNA origin minus ADT origin in Thymus1 is (2, -14) scanner/grid units.
    translation = (2, -14) if dataset == "thymus" else (0, 0)
    if not np.array_equal(rc, pc[order] + translation):
        raise ValueError("Coordinate mismatch after barcode join")
    xy = rc if dataset == "thymus" else rc[:, ::-1]
    spots = [[key, int(x), int(y)] for key,(x,y) in zip(rid,xy)]
    distances = [np.min(np.linalg.norm(rc[np.arange(len(rc)) != i] - p, axis=1)) for i,p in enumerate(rc)]
    result = {"schema":1, "spots":spots, "features":{"RNA":{k:v.tolist() for k,v in rf.items()},
              "Protein":{k:v[order].tolist() for k,v in pf.items()}}, "dimensions":{"RNA":nrf,"Protein":npf},
              "default":defaults, "spacing":float(np.median(distances))}
    if defaults["RNA"] not in rf or defaults["Protein"] not in pf:
        raise ValueError("Default feature is absent")
    OUT.mkdir(exist_ok=True, parents=True)
    path = OUT / f"{dataset}.json"
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(result,allow_nan=False,separators=(",",":")), encoding="utf-8")
    os.replace(temp,path)
    print(f"{dataset}: {len(rid)} matched IDs, aligned coordinates; {nrf} RNA / {npf} ADT; exported {len(rf)} / {len(pf)}. {path.stat().st_size} bytes.")
    return {"count": len(rid), "dimensions": result["dimensions"],
            "coverage": {"RNA": len(rf), "Protein": len(pf)},
            "bounds": [xy.min(axis=0).tolist(), xy.max(axis=0).tolist()]}


def main():
    import argparse
    import sys
    if not __package__:
        sys.path.insert(0, str(BASE))
    from backend.browse import build_browse, write_json

    registry = json.loads((BASE / "src/dataset-registry.json").read_text(encoding="utf8"))["datasets"]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", nargs="?", default="all", choices=["all", *registry])
    args = parser.parse_args()
    facts_file = BASE / "src/dataset-facts.json"
    facts = json.loads(facts_file.read_text(encoding="utf8"))
    for key, entry in registry.items():
        if args.dataset not in ("all", key):
            continue
        if "distribution" in entry:
            payload, facts[key], _ = build_browse(entry["modalities"], RAW)
            write_json(BASE / "public" / entry["browse_file"], payload)
            print(f"{key}: {facts[key]['count']:,} positions, {facts[key]['dimensions']}, browse {facts[key]['coverage']}")
        else:
            facts[key] = prepare(key)
    write_json(facts_file, facts, pretty=True)


if __name__ == "__main__":
    main()

