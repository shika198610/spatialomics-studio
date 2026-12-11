"""Canonical spatial positions and individually aligned, registered modalities."""
from dataclasses import dataclass, replace
from functools import lru_cache
import hashlib
import json
from pathlib import Path

import numpy as np

from backend.adapters import ADAPTERS, adapter_for
from backend.registry import AnalysisError, FACTS, PUBLIC, RAW, modalities, spec


@dataclass(frozen=True)
class DatasetKey:
    dataset: str
    root: Path
    source_versions: tuple
    browse_version: tuple


@dataclass(frozen=True)
class Positions:
    ids: tuple[str, ...]
    xy: np.ndarray


def file_stamp(path):
    try:
        stat = path.stat()
        return stat.st_size, stat.st_mtime_ns
    except FileNotFoundError:
        return ()


def browse_path(dataset, root):
    entry = spec(dataset)
    return (root if entry.get("local") else PUBLIC) / entry["browse_file"]


def source_key(dataset, root=RAW):
    versions = tuple((m, item["sha256"], file_stamp(root / item["matrix_file"]))
                     for m, item in modalities(dataset).items())
    return DatasetKey(dataset, root, versions, file_stamp(browse_path(dataset, root)))


@lru_cache(maxsize=8)
def positions(key):
    try:
        payload = json.loads(browse_path(key.dataset, key.root).read_text(encoding="utf8"))
        ids, xs, ys = zip(*payload["spots"])
        xy = np.column_stack((xs, ys))
        if (len(set(ids)) != len(ids) or not all(ids) or not np.isfinite(xy).all()
                or len(ids) != FACTS[key.dataset]["count"] or len(np.unique(xy,axis=0)) != len(ids)):
            raise ValueError("Invalid canonical position export.")
        return Positions(ids, xy)
    except (OSError, ValueError, KeyError) as exc:
        raise AnalysisError("source_invalid", str(exc)) from exc


def align_positions(target, source):
    if set(target.ids) != set(source.ids):
        raise AnalysisError("position_mismatch", "Source and canonical position IDs do not form the same paired set.")
    index = {position: i for i, position in enumerate(source.ids)}
    order = [index[position] for position in target.ids]
    xy = source.coordinates[order]
    if not np.array_equal(xy, target.xy):
        raise AnalysisError("position_mismatch", "Coordinates disagree after the registered ID alignment.")
    if source.ids == target.ids:
        return source
    return replace(source, ids=target.ids, coordinates=xy, matrix=source.matrix[order])


def modality_spec(dataset, modality):
    entry = modalities(dataset).get(modality)
    if entry is None:
        raise AnalysisError("unknown_modality", f"Modality {modality} is not present in this dataset.")
    return entry


@lru_cache(maxsize=2)
def load_modality(key, modality):
    descriptor = modality_spec(key.dataset, modality)
    adapter = adapter_for(descriptor["type"])
    path = key.root / descriptor["matrix_file"]
    try:
        with path.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != descriptor["sha256"]:
                raise ValueError("Source checksum does not match the registered release.")
        result = align_positions(positions(key), adapter.load(path, descriptor))
        if result.matrix.shape[1] != FACTS[key.dataset]["dimensions"][modality]:
            raise ValueError("Full expression dimension differs from the registered source.")
        return result
    except FileNotFoundError as exc:
        raise AnalysisError("source_missing", "Full source matrix is missing. Run scripts/download_data.py.") from exc
    except (OSError, ValueError, KeyError) as exc:
        raise AnalysisError("source_invalid", str(exc)) from exc


def metadata(dataset, root):
    entry = spec(dataset)
    entries = modalities(dataset)
    availability = {}
    for name, descriptor in entries.items():
        if descriptor["type"] not in ADAPTERS:
            state = "unsupported"
        else:
            state = "ready" if (root / descriptor["matrix_file"]).is_file() else "missing"
        availability[name] = {"type": descriptor["type"], "status": state,
                              "input_state": descriptor["input_state"], "preprocessing": descriptor["preprocessing"]}
    return {"dataset": dataset, "name": entry["name"][0], "source_doi": entry["release_doi"],
            "spatial_version": spatial_version(source_key(dataset,root)),
            "source_sha256": {m: item["sha256"] for m, item in entries.items()},
            "ready": any(m["status"] == "ready" for m in availability.values()),
            "modalities": availability, "reference_labels": entry["reference_labels"],
            **FACTS[dataset]}


@lru_cache(maxsize=8)
def spatial_version(key):
    with browse_path(key.dataset,key.root).open("rb") as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest()

