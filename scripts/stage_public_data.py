"""Stage only the registered, checksum-verified built-in source matrices."""
import argparse
import hashlib
from pathlib import Path
import shutil
from tempfile import NamedTemporaryFile

from backend.registry import RAW, SPECS


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def stage(source, destination):
    matrices = {Path(item["matrix_file"]): item["sha256"]
                for entry in SPECS.values() for item in entry["modalities"] if not entry.get("local")}
    if source == destination or (destination / "local").exists() or (destination / "local").is_symlink():
        raise ValueError("Choose a separate directory for the public built-in sources.")
    for name, expected in matrices.items():
        original = (source / name).resolve()
        if not original.is_relative_to(source) or not original.is_file() or digest(original) != expected:
            raise ValueError(f"Missing or invalid {name}. Run scripts/download_data.py or restore the published file.")
    for name, expected in matrices.items():
        target = destination / name
        if target.is_symlink() or not target.resolve().is_relative_to(destination):
            raise ValueError(f"Unsafe staging path: {name}")
        if target.is_file() and digest(target) == expected:
            target.chmod(0o644)
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=target.parent, delete=False) as temporary:
            temporary_path = Path(temporary.name)
        try:
            shutil.copyfile(source / name, temporary_path)
            if digest(temporary_path) != expected:
                raise ValueError(f"The copy of {name} failed SHA-256 verification.")
            temporary_path.chmod(0o644)
            temporary_path.replace(target)
        finally:
            temporary_path.unlink(missing_ok=True)
    print(f"Verified {len(matrices)} unique source files, {sum((destination / p).stat().st_size for p in matrices):,} bytes.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=RAW)
    parser.add_argument("--destination", type=Path, default=Path("data/public-raw"))
    args = parser.parse_args()
    stage(args.source.resolve(), args.destination.resolve())
