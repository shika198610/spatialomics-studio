"""Exercise PUBLIC_DEMO's HTTP boundary without matrices or a child process."""
import asyncio
import json
import unittest
from types import SimpleNamespace

from backend.public_api import app


class PublicPolicyTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.worker = SimpleNamespace(admitted=0, queue_max=2, active_ids=set(), jobs=set(), pending={})
        app.state.worker = self.worker

    async def call(self, path, method="GET", body=None, headers=None):
        messages = []
        raw = (json.dumps(body).encode() if isinstance(body, dict) else body) or b""
        fields = {"host": "studio.test", "content-type": "application/json"} | (headers or {})
        scope = {"type": "http", "http_version": "1.1", "method": method, "scheme": "https",
                 "asgi": {"version": "3.0", "spec_version": "2.4"},
                 "path": path, "raw_path": path.encode(), "root_path": "", "query_string": b"",
                 "headers": [(key.encode(), value.encode()) for key, value in fields.items()],
                 "client": ("127.0.0.1", 8011), "server": ("studio.test", 443)}

        consumed = False

        async def receive():
            nonlocal consumed
            if consumed:
                await asyncio.Event().wait()
            consumed = True
            return {"type": "http.request", "body": raw, "more_body": False}

        async def send(message):
            messages.append(message)

        await asyncio.wait_for(app(scope, receive, send), 2)
        return messages[0]["status"], json.loads(messages[-1]["body"]) if messages[-1]["body"] else {}

    async def test_local_data_methods_denied(self):
        for path, method in [("/api/local-imports", "POST"), ("/api/local-datasets", "GET"),
                             ("/api/local-datasets/local-example", "DELETE"), ("/api/local-datasets/local-example/slice", "GET")]:
            status, _ = await self.call(path, method)
            self.assertEqual(status, 403)

    async def test_capabilities_and_debug_routes(self):
        status, body = await self.call("/api/capabilities")
        self.assertEqual(status, 200)
        self.assertEqual(body, {"mode": "PUBLIC_DEMO", "local_import": False, "spectral": False})
        for path in ["/docs", "/openapi.json", "/api/openapi.json", "/api/datasets/not-registered/metadata"]:
            self.assertEqual((await self.call(path))[0], 404)

    async def test_origin_body_and_input_boundaries(self):
        self.assertEqual((await self.call("/api/capabilities", headers={"origin": "https://other.test"}))[0], 403)
        self.assertEqual((await self.call("/api/graph", "POST", headers={"content-type": "text/plain"}))[0], 415)
        self.assertEqual((await self.call("/api/graph", "POST", b"x" * 524_289))[0], 413)
        self.assertEqual((await self.call("/api/graph", "POST", b"{"))[0], 422)
        self.assertEqual((await self.call("/api/graph", "POST", {"dataset": "unknown"}))[0], 404)
        status, body = await self.call("/api/clustering", "POST", {"dataset": "hln", "algorithm": "spectral"})
        self.assertEqual((status, body["detail"]["code"]), (422, "algorithm_unavailable"))

    async def test_bound_admission(self):
        self.worker.admitted = 3
        status, body = await self.call("/api/graph", "POST", {"dataset": "hln"})
        self.assertEqual((status, body["detail"]["code"]), (429, "server_busy"))

    async def test_task_tokens_do_not_reveal_inputs(self):
        task = "0" * 32
        self.worker.pending[task] = {"created": 0, "cancelled": False, "parameters": {"private": "example"}}
        status, body = await self.call("/api/tasks/" + task)
        self.assertEqual((status, body["status"]), (200, "queued"))
        self.assertNotIn("parameters", body)
        self.assertEqual((await self.call("/api/tasks/" + task, "DELETE"))[1], {"cancelled": True})
        self.assertTrue(self.worker.pending[task]["cancelled"])
