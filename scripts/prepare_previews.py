"""Regenerate the built-in static PNG previews from their released browse panels."""
import json

from backend.browse import write_json
from backend.preview import generate_preview
from backend.registry import BASE, PUBLIC, SPECS


def main():
    previews={}
    for dataset,entry in SPECS.items():
        modalities=entry["modalities"]
        descriptor=next((item for item in modalities if item["type"] in {"atac","histone"}),modalities[0])
        payload=json.loads((PUBLIC/entry["browse_file"]).read_text(encoding="utf8"))
        path=f"previews/{dataset}.png"
        previews[dataset]={**generate_preview(payload,descriptor,PUBLIC/path),"file":path}
    write_json(BASE/"src/dataset-previews.json",previews,pretty=True)


if __name__ == "__main__":
    main()
