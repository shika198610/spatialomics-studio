"""Cross-check every exported brain measurement against the pinned MuData matrix."""
import json

import h5py
import numpy as np

from backend.adapters import adapter_for
from backend.registry import FACTS, PUBLIC, RAW, SPECS


def main():
    total = 0
    for dataset, entry in SPECS.items():
        if "distribution" not in entry:
            continue
        payload = json.loads((PUBLIC/entry["browse_file"]).read_text(encoding="utf8"))
        ids, xs, ys = zip(*payload["spots"])
        xy = np.column_stack((xs, ys))
        assert len(set(ids)) == len(ids) == FACTS[dataset]["count"]
        for descriptor in entry["modalities"]:
            mode = descriptor["id"]
            filename = RAW/descriptor["matrix_file"]
            source = adapter_for(descriptor["type"]).load(filename, descriptor)
            with h5py.File(filename) as file:
                native = tuple(file["obs/_index"].asstr()[:])
                name = descriptor["group"].split("/")[-1]
                location = np.asarray(file[f"obsmap/{name}"][:]).ravel()
                assert np.all(location > 0) and len(location) == len(source.ids)
                assert tuple(source.ids[i-1] for i in location) == native
                coord_id = tuple(file["obsm/coords/_index"].asstr()[:])
                assert len(coord_id) == len(set(coord_id)) and set(coord_id) == set(ids)
            lookup = {position: i for i, position in enumerate(source.ids)}
            order = [lookup[spot] for spot in ids]
            np.testing.assert_array_equal(source.coordinates[order], xy)
            names = {label: i for i, label in enumerate(source.names)}
            selected = [names[label] for label in payload["features"][mode]]
            values = source.matrix[:, selected][order].toarray()
            np.testing.assert_array_equal(values, np.asarray(list(payload["features"][mode].values())).T)
            total += values.size
        print(f"{dataset}: {len(ids):,} barcodes, source indexed coordinates and both MuData index mappings verified", flush=True)
    print(f"PASS: {total:,} browser values verified against the source matrices.")


if __name__ == "__main__":
    main()
