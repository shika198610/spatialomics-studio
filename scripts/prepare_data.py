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
# RNA panel includes the antibody targets and familiar lymphoid/stromal markers.
MARKERS = "CD74 CD79A CD79B CD3D CD3G NKG7 GNLY LTB IL7R COL1A1 COL1A2 CXCL13 IGKC JCHAIN B2M HLA-DPB1 HLA-DQA1 MS4A1".split()


def read_modality(file, panel=None):
    obs = file["obs/_index"].asstr()[:].tolist()
    names = file["var/_index"].asstr()[:].tolist()
    ids = file["var/gene_ids"].asstr()[:].tolist()
    coords = file["obsm/spatial"][:]
    group = file["X"]
    shape = tuple(group.attrs["shape"])
    if len(set(obs)) != len(obs) or any(not s for s in obs) or not np.isfinite(coords).all():
        raise ValueError("Duplicate/empty spot ID or nonfinite coordinates")
    if coords.shape != (len(obs), 2) or len(np.unique(coords, axis=0)) != len(obs):
        raise ValueError("Invalid spatial geometry")
    if group.attrs["encoding-type"] != "csr_matrix" or shape != (len(obs), len(names)):
        raise ValueError("Unsupported matrix storage")
    values, cols, ptr = (group[key][:] for key in ("data", "indices", "indptr"))
    if not np.isfinite(values).all() or (values < 0).any() or (values % 1 != 0).any():
        raise ValueError("Published X is expected to contain nonnegative integer-valued measurements")
    if len(ptr) != len(obs)+1 or ptr[0] or ptr[-1] != len(values) or len(cols) != len(values) or (np.diff(ptr) < 0).any() or (cols < 0).any() or (cols >= len(names)).any():
        raise ValueError("Invalid CSR structure")
    repeats = Counter(names)
    keys = [s if repeats[s] == 1 else uid for s, uid in zip(names, ids)]
    if len(set(keys)) != len(keys) or any(not s for s in keys):
        raise ValueError("Ambiguous feature ID")
    selected = list(range(len(names)))
    if panel is not None:
        sums = np.bincount(cols, weights=values, minlength=len(names))
        seeded = [i for i, name in enumerate(names) if name in panel]
        selected = list(dict.fromkeys(seeded + np.argsort(-sums, kind="stable").tolist()))[:64]
    out = np.zeros((len(obs), len(selected)), dtype=np.int64)
    lookup = np.full(len(names), -1)
    lookup[selected] = np.arange(len(selected))
    for i in range(len(obs)):
        rg = slice(ptr[i], ptr[i+1])
        dest = lookup[cols[rg]]
        ok = dest >= 0
        np.add.at(out[i], dest[ok], values[rg][ok].astype(np.int64))
    return obs, coords, len(names), {keys[j]: out[:, i] for i, j in enumerate(selected)}


def main():
    for name, digest in DIGESTS.items():
        if hashlib.sha256((RAW / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Source digest mismatch: {name}")
    with h5py.File(RAW / "adata_ADT.h5ad") as protein, h5py.File(RAW / "adata_RNA.h5ad") as rna:
        pid, pc, npf, pf = read_modality(protein)
        rid, rc, nrf, rf = read_modality(rna, set(protein["var/_index"].asstr()[:]) | set(MARKERS))
    if set(rid) != set(pid):
        raise ValueError("Barcode sets differ")
    index = {key:i for i,key in enumerate(pid)}
    order = [index[key] for key in rid]
    if not np.array_equal(rc, pc[order]):
        raise ValueError("Coordinate mismatch after barcode join")
    # Keep the second coordinate horizontal and the first vertical; no physical unit assumed.
    spots = [[key, int(col), int(row)] for key,(row,col) in zip(rid,rc)]
    distances = [np.min(np.linalg.norm(rc[np.arange(len(rc)) != i] - p, axis=1)) for i,p in enumerate(rc)]
    result = {"schema":1, "spots":spots, "features":{"RNA":{k:v.tolist() for k,v in rf.items()},
              "Protein":{k:v[order].tolist() for k,v in pf.items()}}, "dimensions":{"RNA":nrf,"Protein":npf},
              "default":{"RNA":"MS4A1","Protein":"MS4A1"}, "spacing":float(np.median(distances))}
    OUT.mkdir(exist_ok=True, parents=True)
    path = OUT / "hln.json"
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(result,allow_nan=False,separators=(",",":")), encoding="utf-8")
    os.replace(temp,path)
    print(f"{len(rid)} matched barcodes; {nrf} RNA / {npf} ADT; exported {len(rf)} / {len(pf)}. {path.stat().st_size} bytes.")


if __name__ == "__main__":
    main()

