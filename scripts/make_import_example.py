"""Write a small, synthetic RNA H5AD for the import tutorial."""
from pathlib import Path

import h5py
import numpy as np


def main():
    target = Path(__file__).resolve().parents[1] / "public" / "examples" / "teaching-rna-counts.h5ad"
    target.parent.mkdir(parents=True, exist_ok=True)
    positions = np.arange(48)
    counts = (positions[:, None] + np.arange(12)[None, :] * 3) % 17
    with h5py.File(target, "w") as file:
        file.attrs.update({"encoding-type": "anndata", "encoding-version": "0.1.0"})
        text = h5py.string_dtype("utf-8")
        for axis, names in (("obs", [f"demo-spot-{i:02d}" for i in positions]),
                            ("var", [f"demo-feature-{i:02d}" for i in range(counts.shape[1])])):
            group = file.create_group(axis)
            group.attrs.update({"_index": "_index", "encoding-type": "dataframe", "encoding-version": "0.2.0"})
            group.attrs["column-order"] = np.array([], dtype=text)
            index = group.create_dataset("_index", data=names, dtype=text)
            index.attrs.update({"encoding-type": "string-array", "encoding-version": "0.2.0"})
        matrix = file.create_dataset("X", data=counts)
        matrix.attrs.update({"encoding-type": "array", "encoding-version": "0.2.0"})
        obsm = file.create_group("obsm")
        obsm.attrs.update({"encoding-type": "dict", "encoding-version": "0.1.0"})
        coordinates = obsm.create_dataset("spatial", data=np.column_stack((positions % 8, positions // 8)))
        coordinates.attrs.update({"encoding-type": "array", "encoding-version": "0.2.0"})


if __name__ == "__main__":
    main()
