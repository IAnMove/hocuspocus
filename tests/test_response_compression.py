"""Text replies are compressed; live events, ranges and media pass through byte for byte."""
from __future__ import annotations

import asyncio
import gzip
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.requests import Request

from services.response_compression import ResponseCompressionMiddleware, install_response_compression

ROOT = Path(__file__).resolve().parents[1]


async def _call(app, path: str, headers: dict | None = None, on_message=None) -> list[dict]:
    """Drive the ASGI app and keep every message as it is sent (TestClient would join them)."""
    sent: list[dict] = []
    scope = {
        "type": "http", "asgi": {"version": "3.0", "spec_version": "2.3"}, "http_version": "1.1",
        "method": "GET", "scheme": "http", "path": path, "raw_path": path.encode(), "query_string": b"",
        "root_path": "", "server": ("testserver", 80), "client": ("127.0.0.1", 1),
        "headers": [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()],
    }
    requested = False
    finished = asyncio.Event()

    async def receive():
        nonlocal requested
        if not requested:
            requested = True
            return {"type": "http.request", "body": b"", "more_body": False}
        await finished.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        sent.append(message)
        if on_message:
            on_message(message)

    await app(scope, receive, send)
    finished.set()
    return sent


def _reply(messages: list[dict]) -> tuple[int, dict, bytes]:
    start = messages[0]
    headers = {k.decode().lower(): v.decode() for k, v in start["headers"]}
    return start["status"], headers, b"".join(m.get("body", b"") for m in messages[1:])


def _app(tmp_path: Path) -> FastAPI:
    app = FastAPI()

    @app.middleware("http")
    async def wrapped(request: Request, call_next):  # both servers have middleware of this kind
        return await call_next(request)

    @app.get("/json")
    def large_json():
        return JSONResponse({"items": ["synthetic"] * 500})

    @app.get("/small")
    def small_json():
        return {"ok": True}

    (tmp_path / "app.js").write_text("const synthetic = 1\n" * 20000, encoding="utf-8")
    (tmp_path / "clip.mp4").write_bytes(bytes(range(256)) * 1000)
    (tmp_path / "shot.png").write_bytes(b"\x89PNG" + b"\0" * 5000)
    app.mount("/", StaticFiles(directory=tmp_path))
    install_response_compression(app)
    return app


def test_text_replies_are_gzipped_and_decode_to_the_same_bytes(tmp_path) -> None:
    app = _app(tmp_path)
    accept = {"Accept-Encoding": "gzip, br"}
    for path, original in (("/app.js", (tmp_path / "app.js").read_bytes()), ("/json", None)):
        status, headers, body = _reply(asyncio.run(_call(app, path, accept)))
        plain = _reply(asyncio.run(_call(app, path)))[2]
        assert status == 200 and headers["content-encoding"] == "gzip"
        assert "accept-encoding" in headers["vary"].lower()
        assert gzip.decompress(body) == plain and len(body) < len(plain) / 2
        assert original is None or plain == original
        assert "content-length" not in headers or int(headers["content-length"]) == len(body)


def test_the_compressed_file_still_answers_304(tmp_path) -> None:
    app = _app(tmp_path)
    etag = _reply(asyncio.run(_call(app, "/app.js", {"Accept-Encoding": "gzip"})))[1]["etag"]
    status, _, body = _reply(asyncio.run(_call(app, "/app.js", {"Accept-Encoding": "gzip", "If-None-Match": etag})))
    assert status == 304 and body == b""


def test_ranges_media_and_small_replies_are_unchanged(tmp_path) -> None:
    app = _app(tmp_path)
    clip = (tmp_path / "clip.mp4").read_bytes()
    for path, data in (("/clip.mp4", clip), ("/app.js", (tmp_path / "app.js").read_bytes())):
        status, headers, body = _reply(asyncio.run(_call(app, path, {"Accept-Encoding": "gzip", "Range": "bytes=10-5009"})))
        assert status == 206 and "content-encoding" not in headers
        assert headers["content-range"] == f"bytes 10-5009/{len(data)}"
        assert headers["content-length"] == "5000" and body == data[10:5010]
    for path in ("/clip.mp4", "/shot.png", "/small"):
        status, headers, body = _reply(asyncio.run(_call(app, path, {"Accept-Encoding": "gzip"})))
        assert status == 200 and "content-encoding" not in headers and int(headers["content-length"]) == len(body)


def test_an_event_stream_is_delivered_event_by_event() -> None:
    app = FastAPI()

    async def main():
        delivered = asyncio.Queue()
        seen: list[bytes] = []

        async def events():
            for index in range(3):
                yield f"data: {'x' * 4000}{index}\n\n"
                # The next event is produced only after the client got this one.
                await asyncio.wait_for(delivered.get(), 5)

        @app.get("/events")
        async def stream():
            return StreamingResponse(events(), media_type="text/event-stream")

        def on_message(message):
            if message["type"] == "http.response.body" and message.get("body"):
                seen.append(message["body"])
                delivered.put_nowait(True)

        messages = await _call(ResponseCompressionMiddleware(app), "/events", {"Accept-Encoding": "gzip"}, on_message)
        return messages, seen

    messages, seen = asyncio.run(main())
    assert "content-encoding" not in _reply(messages)[1]
    assert [chunk[-3:-2] for chunk in seen] == [b"0", b"1", b"2"]


def test_both_servers_install_it() -> None:
    for name in ("_launch_runtime.py", "core_runtime.py"):
        assert "install_response_compression(api)" in (ROOT / "app" / name).read_text(encoding="utf-8"), name
