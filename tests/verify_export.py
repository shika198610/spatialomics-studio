"""Independently cross-check every exported coordinate and value against source CSR rows."""
from pathlib import Path
import json
from collections import Counter

import h5py
import numpy as np

root = Path(__file__).resolve().parents[1]
data = json.loads((root / "public/data/hln.json").read_text(encoding="utf8"))
checks = 0
for mod, file in [("RNA", "adata_RNA.h5ad"), ("Protein", "adata_ADT.h5ad")]:
    with h5py.File(root / "data/raw" / file) as adata:
        features = data["features"][mod]
        names = adata["var/_index"].asstr()[:]
        counts = Counter(names)
        gene_ids = adata["var/gene_ids"].asstr()[:]
        indices = {name if counts[name] == 1 else uid: i for i, (name, uid) in enumerate(zip(names, gene_ids))}
        columns = [indices[k] for k in features]
        barcodes = {k:i for i,k in enumerate(adata["obs/_index"].asstr()[:])}
        assert len(barcodes) == len(data["spots"])
        mat = adata["X"]
        ptr, col, val = (mat[key][:] for key in ("indptr", "indices", "data"))
        coords = adata["obsm/spatial"][:]
        exported = np.array(list(features.values())).T
        for i, (barcode, x, y) in enumerate(data["spots"]):
            j = barcodes[barcode]
            assert (coords[j] == [y, x]).all()
            row = slice(ptr[j], ptr[j+1])
            # Independently reconstruct this complete row and then index by feature IDs.
            dense = np.bincount(col[row], weights=val[row], minlength=len(names))
            np.testing.assert_array_equal(dense[columns], exported[i])
            checks += len(columns)
print(f"PASS: {checks:,} expression values; both coordinate pairs for {len(data['spots']):,} barcodes.")

