"""The Uploads view serves its files, and an oversized upload stops while it arrives."""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI, Response
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))

from routers import uploads  # noqa: E402
from services import output_listing  # noqa: E402
from services.core_workspace import safe_join  # noqa: E402

LIMIT = 1024 * 1024


def _workspace_dir(name):
    from fastapi import HTTPException

    if name == "__uploads__":
        raise HTTPException(status_code=400, detail="Invalid workspace name")
    return "outputs"


def test_every_url_of_the_uploads_view_answers(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "uploads").mkdir()
    (tmp_path / "uploads" / "a.mp3").write_bytes(b"sound")
    for name, value in (("_workspace_dir", _workspace_dir), ("_safe_join", safe_join),
                        ("_load_favorites", lambda root: set())):
        monkeypatch.setattr(output_listing, name, value)
    app = FastAPI()
    app.get("/api/v1/file/{filename:path}")(output_listing.serve_file)
    client = TestClient(app)

    rows = output_listing.list_outputs(Response(), workspace="__uploads__")["outputs"]

    assert [row["name"] for row in rows] == ["a.mp3"]
    for row in rows:
        answered = client.get(row["url"])
        assert (answered.status_code, answered.content) == (200, b"sound")


@pytest.fixture
def upload_app(tmp_path, monkeypatch):
    monkeypatch.setattr(uploads, "MAX_IMAGE_UPLOAD_BYTES", LIMIT)
    monkeypatch.setattr(uploads, "MULTIPART_OVERHEAD_BYTES", 4096)

    async def stream(upload, destination, *, max_bytes):
        raise AssertionError("an oversized body must not reach the file copy")

    app = FastAPI()
    app.include_router(uploads.create_uploads_router(
        uploads_dir=lambda: str(tmp_path), stream_upload=stream, transcode_upload=stream,
        probe_video_metadata=lambda path: None, safe_join=safe_join, output_fallback=lambda name: None))
    return app


@pytest.mark.parametrize("declare_length", [False, True])
def test_the_cap_stops_the_body_while_it_arrives(upload_app, declare_length):
    head = b'--x\r\nContent-Disposition: form-data; name="file"; filename="big.bin"\r\n\r\n'
    chunks = [head] + [bytes(256 * 1024)] * 40 + [b"\r\n--x--\r\n"]
    headers = [(b"content-type", b"multipart/form-data; boundary=x")]
    if declare_length:
        headers.append((b"content-length", str(sum(map(len, chunks))).encode()))
    received, sent = [], []

    async def receive():
        chunk = chunks[len(received)]
        received.append(chunk)
        return {"type": "http.request", "body": chunk, "more_body": len(received) < len(chunks)}

    async def send(message):
        sent.append(message)

    scope = {"type": "http", "method": "POST", "path": "/api/v1/upload", "raw_path": b"/api/v1/upload",
             "root_path": "", "scheme": "http", "query_string": b"", "headers": headers,
             "client": ("127.0.0.1", 1), "server": ("127.0.0.1", 80), "http_version": "1.1", "asgi": {"version": "3.0"}}
    asyncio.run(upload_app(scope, receive, send))

    assert sent[0]["status"] == 413
    assert len(received) == 0 if declare_length else len(received) < 10
