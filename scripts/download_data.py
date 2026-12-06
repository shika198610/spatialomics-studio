"""Fetch registered full input matrices from their pinned public releases."""
from pathlib import Path
import hashlib
import io
import json
import os
import re
import subprocess
import tempfile
import zipfile
import zlib

URL = "https://zenodo.org/records/14591305/files/Data.zip"
ROOT = Path(__file__).resolve().parents[1] / "data" / "raw"


class RemoteZip(io.RawIOBase):
    """A seekable read-only file for zipfile, including servers with caching proxies."""

    def __init__(self, url=URL):
        self.url = url
        headers = subprocess.check_output(["curl", "-fsSIL", "--retry", "3", url], text=True)
        self.size = int(re.findall(r"(?im)^content-length:\s*(\d+)", headers)[-1])
        self.pos = 0

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=0):
        pos = (0, self.pos, self.size)[whence] + offset
        if pos < 0:
            raise OSError("negative offset")
        self.pos = pos
        return pos

    def read(self, size=-1):
        end = self.size if size < 0 else min(self.size, self.pos + size)
        if self.pos >= end:
            return b""
        span = f"{self.pos}-{end - 1}"
        data = subprocess.check_output(["curl", "-fsSL", "--retry", "3", "--range", span,
                                        self.url + "?range=" + span])
        if len(data) != end - self.pos:
            raise ValueError("Unexpected range length")
        self.pos = end
        return data


def extract(url, members):
    with zipfile.ZipFile(RemoteZip(url)) as archive:
        for name, dest in members.items():
            dest.parent.mkdir(exist_ok=True, parents=True)
            info = archive.getinfo(name)
            if dest.exists() and dest.stat().st_size == info.file_size:
                if zlib.crc32(dest.read_bytes()) == info.CRC:
                    continue
            # Read the compressed member in one request. zipfile verifies its CRC.
            content = archive.read(name)
            with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as tmp:
                tmp.write(content)
            try:
                os.replace(tmp.name, dest)
            finally:
                Path(tmp.name).unlink(missing_ok=True)
            print(name, info.file_size, flush=True)


MOUSE = {"spleen": "Dataset1_Mouse_Spleen1", "thymus": "Dataset3_Mouse_Thymus1"}
GLUE = "https://zenodo.org/records/10362607/files/Data_SpatialGlue.zip"


def distributed_sources():
    registry = ROOT.parents[1] / "src/dataset-registry.json"
    entries = json.loads(registry.read_text(encoding="utf8"))["datasets"]
    return {key: entry for key, entry in entries.items() if "distribution" in entry}


def fetch_source(entry):
    release = entry["distribution"]
    descriptor = entry["modalities"][0]
    target = ROOT / descriptor["matrix_file"]
    target.parent.mkdir(parents=True, exist_ok=True)

    def verified(path):
        if not path.is_file() or path.stat().st_size != release["bytes"]:
            return False
        with path.open("rb") as stream:
            return hashlib.file_digest(stream, "sha256").hexdigest() == descriptor["sha256"]

    if not verified(target):
        part = target.with_suffix(".download")
        if not verified(part):
            if part.exists() and part.stat().st_size >= release["bytes"]:
                part.unlink()
            url = f"https://zenodo.org/records/{release['record']}/files/{release['name']}?download=1"
            subprocess.run(["curl", "-fsSL", "--retry", "2", "--max-time", "540", "--continue-at", "-",
                            "-o", str(part), url], check=True)
        if not verified(part):
            raise ValueError(f"Source checksum mismatch: {release['name']}")
        os.replace(part, target)
    print(f"{release['name']}: verified {release['bytes']:,} bytes", flush=True)


def main():
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    distributed = distributed_sources()
    parser.add_argument("dataset", nargs="?", default="all", choices=["all", "hln", *MOUSE, *distributed])
    args = parser.parse_args()
    if args.dataset in ("all", "hln"):
        names = ["README.txt", "HLN/adata_ADT.h5ad", "HLN/adata_RNA.h5ad", "HLN/GT_labels.txt"]
        extract(URL, {n: ROOT / Path(n).name for n in names})
    mouse = {
        f"Data_SpatialGlue/{folder}/{name}": ROOT / key / name
        for key, folder in MOUSE.items() if args.dataset in ("all", key)
        for name in ("adata_ADT.h5ad", "adata_RNA.h5ad")
    }
    if mouse:
        extract(GLUE, mouse)
    for key, entry in distributed.items():
        if args.dataset in ("all", key):
            fetch_source(entry)


if __name__ == "__main__":
    main()

