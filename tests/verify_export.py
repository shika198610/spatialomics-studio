"""Cross-check the three v0.3 exports against their independent H5AD files."""
from pathlib import Path
import json
from collections import Counter

import h5py
import numpy as np

root = Path(__file__).resolve().parents[1]
facts = json.loads((root / "src/dataset-facts.json").read_text(encoding="utf8"))
for dataset in ("hln", "spleen", "thymus"):
    fact = facts[dataset]
    data = json.loads((root / "public/data" / f"{dataset}.json").read_text(encoding="utf8"))
    folder = root / "data/raw" / ("" if dataset == "hln" else dataset)
    checks = 0
    for mod, file in [("RNA", "adata_RNA.h5ad"), ("Protein", "adata_ADT.h5ad")]:
        with h5py.File(folder / file) as adata:
            features = data["features"][mod]
            names = adata["var/_index"].asstr()[:]
            counts = Counter(names)
            gene_ids = adata["var/gene_ids"].asstr()[:] if "var/gene_ids" in adata else names
            indices = {name if counts[name] == 1 else uid: i for i, (name, uid) in enumerate(zip(names, gene_ids))}
            columns = [indices[k] for k in features]
            barcodes = {k:i for i,k in enumerate(adata["obs/_index"].asstr()[:])}
            assert len(barcodes) == len(data["spots"]) == fact["count"]
            assert len(names) == fact["dimensions"][mod] == data["dimensions"][mod]
            assert len(columns) == fact["coverage"][mod]
            mat = adata["X"]
            sparse = isinstance(mat, h5py.Group)
            if sparse:
                ptr, col, val = (mat[key][:] for key in ("indptr", "indices", "data"))
            if dataset == "thymus":
                obs = adata["obs"]
                coords = np.column_stack([obs["x"][:],obs["y"][:]])
                # Decode the exact bin location independently from each ID and
                # the RNA grid origin, then check the modality's own x/y too.
                offset = np.array([2,-14]) if mod == "Protein" else np.zeros(2)
                assert set(map(tuple, coords)) == set(map(tuple, adata["obsm/spatial"][:]))
            else:
                coords = adata["obsm/spatial"][:][:, ::-1]
                offset = np.zeros(2)
            exported = np.array(list(features.values())).T
            xy = np.array([s[1:] for s in data["spots"]])
            assert [xy.min(axis=0).tolist(),xy.max(axis=0).tolist()] == fact["bounds"]
            for i, (barcode, x, y) in enumerate(data["spots"]):
                j = barcodes[barcode]
                if dataset == "thymus":
                    bins = np.array([int(v) for v in barcode.split("_")])
                    np.testing.assert_array_equal(bins * 100 + [8919,11070], [x,y])
                np.testing.assert_array_equal(coords[j] + offset, [x, y])
                if sparse:
                    row = slice(ptr[j], ptr[j+1])
                    dense = np.bincount(col[row], weights=val[row], minlength=len(names))
                else:
                    dense = mat[j]
                np.testing.assert_array_equal(dense[columns], exported[i])
                checks += len(columns)
    print(f"PASS: {dataset}; {checks:,} expression values and both coordinate pairs for {len(data['spots']):,} positions.")
