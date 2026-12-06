"""Exercise the loopback upload protocol and restart using isolated fixture files."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import h5py

from tests.test_epigenomic import write_counts


def call(origin, path, method="GET", data=None, token=None, extra=None):
    headers = {"Origin": origin} if method != "GET" else {}
    if isinstance(data, dict):
        data = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    elif data is not None:
        headers["Content-Type"] = "application/octet-stream"
    if token:
        headers["X-Studio-Local-Token"] = token
    headers.update(extra or {})
    try:
        handler = urlopen(Request(origin+"/api/"+path, data, headers, method=method), timeout=10)
    except HTTPError as error:
        handler = error
    with handler as response:
        body = response.read()
        return response.status, json.loads(body) if body and "application/json" in response.headers.get("Content-Type", "") else body


@contextmanager
def server(root):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port = sock.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    args = [sys.executable,"-m","uvicorn","backend.main:app","--host","127.0.0.1","--port",str(port),"--no-access-log"]
    proc = subprocess.Popen(args,env={**os.environ,"STUDIO_RAW_DIR":str(root)},stdout=subprocess.DEVNULL)
    try:
        deadline = monotonic()+30
        while True:
            try:
                assert call(origin,"health")[0] == 200
                break
            except URLError:
                if monotonic()>deadline or proc.poll() is not None:
                    raise
                sleep(.2)
        yield origin
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def manifest(files, ids, kind="atac"):
    return {"name":"Synthetic transport fixture","species":"Test","tissue":"Test","assay":"Test",
            "modalities":[{"filename":path.name,"size":path.stat().st_size,"type":kind,"id":name,
                           "input_state":"peak_counts_before_tfidf"} for path,name in zip(files,ids,strict=True)]}


def upload(origin, token, files, names):
    status, body = call(origin,"local-imports","POST",manifest(files,names),token)
    assert status == 201, body
    key = body["id"]
    for index, path in enumerate(files):
        status, uploaded = call(origin,f"local-imports/{key}/files/{index}","PUT",path.read_bytes(),token)
        assert status == 204, uploaded
    assert call(origin,f"local-imports/{key}/commit","POST",token=token)[0] == 202
    deadline = monotonic()+30
    while monotonic() < deadline:
        status, task = call(origin,f"tasks/{key}")
        if status == 200 and task["status"] in {"completed","failed"}:
            return task
        sleep(.15)
    raise AssertionError("Import task did not terminate.")


def main():
    with TemporaryDirectory() as temp:
        root = Path(temp)
        a,b,c = [root/name for name in ("a.h5ad","b.h5ad","c.h5ad")]
        for path in (a,b,c):
            write_counts(path)
        with h5py.File(c,"r+") as file:
            file["obsm/spatial"][0,0] += 100
        raw = root/"raw"
        with server(raw) as origin:
            token = call(origin,"import-options")[1]["token"]
            for extra in ({"Origin":"https://outside.example"},{"Sec-Fetch-Site":"cross-site"}):
                assert call(origin,"local-imports","POST",manifest([a],["ATAC"]),token,extra)[0] == 403
            assert call(origin,"local-imports","POST",manifest([a],["ATAC"]))[0] == 403
            status, error = call(origin,"local-imports","POST",manifest([a],["ATAC"],"unknown"),token)
            assert status == 422 and error["detail"]["code"] == "unsupported_modality", error
            mismatch = upload(origin, token, [a,c], ["ATAC","Peak"])
            assert mismatch["status"] == "failed" and mismatch["error"]["code"] == "position_mismatch", mismatch
            assert not list((raw/"local").iterdir())
            paired = upload(origin, token, [a,b], ["ATAC","Peak"])
            assert paired["status"] == "completed" and paired["completed"] == paired["total"] == 5, paired
            dataset = paired["result"]["dataset"]
            assert call(origin,f"local-datasets/{dataset}/preview.png")[1].startswith(b"\x89PNG\r\n\x1a\n")
        with server(raw) as origin:
            token = call(origin,"import-options")[1]["token"]
            catalog = call(origin,"local-datasets")[1]
            assert catalog["facts"][dataset]["count"] == 60
            assert call(origin,f"local-datasets/{dataset}","DELETE",token=token)[0] == 204
            assert not call(origin,"local-datasets")[1]["datasets"]
            assert call(origin,f"local-datasets/{dataset}/slice")[0] == 404
            assert len(list((raw/"local").glob("retired-*")))==1
    print("PASS loopback guards, unknown modality, coordinate mismatch and cleanup, paired import, preview, process restart and archival.")


if __name__ == "__main__":
    main()
