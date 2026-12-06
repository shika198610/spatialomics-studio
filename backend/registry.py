"""Small shared configuration for the local datasets and their source versions."""
from pathlib import Path
import json

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "data/raw"
PUBLIC = BASE / "public"
REGISTRY = BASE / "src/dataset-registry.json"
DESCRIPTORS = json.loads(REGISTRY.read_text(encoding="utf8"))
SPECS = DESCRIPTORS["datasets"]
FACTS = json.loads((BASE / "src/dataset-facts.json").read_text(encoding="utf8"))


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

