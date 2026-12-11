#!/usr/bin/env bash
set -eu

python -m uvicorn backend.public_api:app --host 127.0.0.1 --port 8000 \
    --workers 1 --limit-concurrency 48 --no-server-header --no-access-log &
api=$!
nginx -e stderr -g 'daemon off;' &
proxy=$!

cleanup() {
    kill -TERM "$api" "$proxy" 2>/dev/null || true
    wait "$api" "$proxy" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 143' TERM INT
wait -n "$api" "$proxy"
