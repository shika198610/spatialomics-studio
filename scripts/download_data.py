"""Fetch only human lymph node members of the published PRAGA ZIP via HTTP ranges."""
from pathlib import Path
import io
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

    def __init__(self):
        headers = subprocess.check_output(["curl", "-fsSIL", "--retry", "3", URL], text=True)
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
                                        URL + "?range=" + span])
        if len(data) != end - self.pos:
            raise ValueError("Unexpected range length")
        self.pos = end
        return data


def main():
    ROOT.mkdir(exist_ok=True, parents=True)
    with zipfile.ZipFile(RemoteZip()) as archive:
        members = ["README.txt", "HLN/adata_ADT.h5ad", "HLN/adata_RNA.h5ad", "HLN/GT_labels.txt"]
        print(members, flush=True)
        for name in members:
            dest = ROOT / Path(name).name
            info = archive.getinfo(name)
            if dest.exists() and dest.stat().st_size == info.file_size:
                if zlib.crc32(dest.read_bytes()) == info.CRC:
                    continue
            # Read the compressed member in one request. zipfile verifies its CRC.
            content = archive.read(name)
            with tempfile.NamedTemporaryFile(dir=ROOT, delete=False) as tmp:
                tmp.write(content)
            try:
                os.replace(tmp.name, dest)
            finally:
                Path(tmp.name).unlink(missing_ok=True)
            print(dest.name, info.file_size, flush=True)


if __name__ == "__main__":
    main()

