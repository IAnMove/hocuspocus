"""A JSON body a route cannot read answers 400, not 500."""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))

from services.malformed_json import MalformedJsonMiddleware  # noqa: E402

JSON = {"content-type": "application/json"}


@pytest.fixture
def client():
    api = FastAPI()
    api.add_middleware(MalformedJsonMiddleware)

    @api.post("/by-hand")
    async def by_hand(request: Request):
        body = await request.json()
        return {"name": body.get("name")}

    @api.post("/any")
    async def any_shape(request: Request):
        return {"body": await request.json()}

    @api.post("/broken")
    async def broken(request: Request):
        await request.json()
        raise RuntimeError("a real server bug")

    return TestClient(api, raise_server_exceptions=False)


@pytest.mark.parametrize("content", [b"{bad", b"\xff\xfe", b"[]", b'"text"', b"null"])
def test_unreadable_bodies_are_the_clients_fault(client, content):
    answer = client.post("/by-hand", content=content, headers=JSON)
    assert answer.status_code == 400
    assert answer.json()["detail"]


def test_good_requests_and_other_shapes_pass_through(client):
    assert client.post("/by-hand", json={"name": "a"}).json() == {"name": "a"}
    assert client.post("/any", json=[1, 2]).json() == {"body": [1, 2]}
    assert client.post("/by-hand", content=b"{bad", headers={"content-type": "text/plain"}).status_code == 500


def test_a_server_bug_with_a_good_body_stays_a_500(client):
    assert client.post("/broken", json={}).status_code == 500


class _NoAccumulation(bytes):
    """Fails if a chunk is added to a growing body, which copies everything read so far each time."""

    def __radd__(self, other):
        raise AssertionError("request body grown by repeated concatenation")


def test_a_chunked_body_is_joined_once_and_parsed_only_after_a_failure(monkeypatch):
    from services import malformed_json

    chunks = [_NoAccumulation(b'{"a":"'), _NoAccumulation(b"x" * 10), _NoAccumulation(b'"}')]
    parsed, seen = [], []
    monkeypatch.setattr(malformed_json, "_problem", parsed.append)

    async def receive():
        chunk = chunks.pop(0)
        return {"type": "http.request", "body": chunk, "more_body": bool(chunks)}

    async def app(scope, receive, send):
        seen.append(await receive())
        await send({"type": "http.response.start", "status": 200, "headers": []})

    async def send(message):
        pass

    scope = {"type": "http", "method": "POST", "path": "/x", "headers": [(b"content-type", b"application/json")]}
    asyncio.run(malformed_json.MalformedJsonMiddleware(app)(scope, receive, send))

    assert seen == [{"type": "http.request", "body": b'{"a":"xxxxxxxxxx"}', "more_body": False}]
    assert parsed == []
