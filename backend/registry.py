"""Small shared configuration for the local datasets and their source versions."""
from pathlib import Path
import json
import re

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "data/raw"
PUBLIC = BASE / "public"
REGISTRY = BASE / "src/dataset-registry.json"
DESCRIPTORS = json.loads(REGISTRY.read_text(encoding="utf8"))
SPECS = DESCRIPTORS["datasets"]
FACTS = json.loads((BASE / "src/dataset-facts.json").read_text(encoding="utf8"))
LOCAL_ID = re.compile(r"local-[a-z0-9][a-z0-9-]{1,24}")


def local_directory(root, dataset):
    if not LOCAL_ID.fullmatch(dataset):
        raise ValueError("Use a local- ID with 2–25 lowercase letters, digits or hyphens after the prefix.")
    folder = root / "local" / dataset
    if not folder.resolve().is_relative_to(root.resolve()) or (root / "local").is_symlink() or folder.is_symlink():
        raise ValueError("Local dataset paths must stay inside the local data directory.")
    return folder


def register_local(root):
    for path in sorted((root / "local").glob("local-*/registration.json")):
        key = path.parent.name
        try:
            if key in SPECS or not path.resolve().is_relative_to(local_directory(root, key).resolve()):
                continue
            body = json.loads(path.read_text(encoding="utf8"))
            entry, facts = body["dataset"], body["facts"]
            expected = f"local/{key}/"
            if not entry.get("local") or entry["browse_file"] != expected + "browse.json" or any(
                    item["matrix_file"] != expected + f"modality-{i}.h5ad" for i, item in enumerate(entry["modalities"])):
                continue
            if any(candidate.is_symlink() or not candidate.resolve().is_relative_to(path.parent.resolve())
                   for candidate in [path.parent/"browse.json", *(root/item["matrix_file"] for item in entry["modalities"])]):
                continue
        except (OSError, ValueError, KeyError, TypeError):
            continue
        FACTS[key], SPECS[key] = facts, entry


class AnalysisError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def spec(dataset):
    if dataset not in SPECS:
        raise AnalysisError("unknown_dataset", "Unknown dataset.")
    return SPECS[dataset]


def modalities(dataset):
    return {entry["id"]: entry for entry in spec(dataset)["modalities"]}

