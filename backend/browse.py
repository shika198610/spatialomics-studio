"""Build a bounded browsing panel from complete, ID-aligned modalities."""
from pathlib import Path
import hashlib
import json
import os
from tempfile import NamedTemporaryFile

import numpy as np
from scipy.spatial import cKDTree

from backend.adapters import adapter_for
from backend.datasets import Positions, align_positions

RNA_MARKERS = ("Mbp", "Plp1", "Snap25", "Slc17a7", "Gad1", "Aqp4", "Reln", "Foxp2", "Pdgfra", "Sox10")


def digest(path, algorithm="sha256"):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, algorithm).hexdigest()


def write_json(path: Path, value, *, pretty=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile("w", dir=path.parent, encoding="utf8", delete=False) as stream:
        temp = Path(stream.name)
        try:
            json.dump(value, stream, ensure_ascii=False, allow_nan=False,
                      indent=2 if pretty else None, separators=None if pretty else (",", ":"))
            stream.write("\n")
        except BaseException:
            stream.close()
            temp.unlink(missing_ok=True)
            raise
    try:
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def browse_features(source, limit, markers=()):
    names = source.names
    index = {name.casefold(): i for i, name in enumerate(names)}
    requested = [index[name.casefold()] for name in markers if name.casefold() in index]
    support = np.asarray(source.matrix.getnnz(axis=0)).ravel()
    ranked = np.argsort(-support, kind="stable")
    ranked = ranked[support[ranked] > 0]
    selected = list(dict.fromkeys(requested + ranked[:limit].tolist()))[:limit]
    if not selected:
        raise ValueError("The matrix has no nonzero browsing features.")
    displayed = source.matrix[:, selected].toarray()
    if source.audit["integer_valued"] and displayed.max() < 2**53:
        displayed = displayed.astype(np.int64, copy=False)
    return {names[column]: displayed[:, i].tolist() for i, column in enumerate(selected)}


def build_browse(descriptors, root, *, feature_limit=48):
    features, defaults, dimensions, audits = {}, {}, {}, {}
    canonical = None
    verified = set()
    for descriptor in descriptors:
        mode, kind = descriptor["id"], descriptor["type"]
        path = root/descriptor["matrix_file"]
        identity = path, descriptor["sha256"]
        if identity not in verified:
            if digest(path) != descriptor["sha256"]:
                raise ValueError(f"Source checksum mismatch: {path.name}")
            verified.add(identity)
        source = adapter_for(kind).load(path, descriptor)
        canonical = canonical or Positions(source.ids, source.coordinates)
        source = align_positions(canonical, source)
        defaults_for_panel = RNA_MARKERS if kind == "rna" else ()
        features[mode] = browse_features(source, feature_limit, defaults_for_panel)
        defaults[mode] = next(iter(features[mode]))
        dimensions[mode] = source.matrix.shape[1]
        audits[mode] = source.audit
    if canonical is None or len(canonical.ids) < 2:
        raise ValueError("At least two spatial positions are required.")
    xy = canonical.xy
    spacing = float(np.median(cKDTree(xy).query(xy, k=2)[0][:, 1]))
    payload = {"schema": 1, "spots": [[key, *point] for key, point in zip(canonical.ids, xy.tolist())],
               "features": features, "dimensions": dimensions, "default": defaults, "spacing": spacing}
    facts = {"count": len(canonical.ids), "dimensions": dimensions,
             "coverage": {mode: len(values) for mode, values in features.items()},
             "bounds": [xy.min(axis=0).tolist(), xy.max(axis=0).tolist()]}
    return payload, facts, audits
