"""Gzip for the text the app sends: JSON, JavaScript, CSS, HTML and SVG.

Only a finished response that declares its ``Content-Length`` is compressed.
That leaves everything live or partial as it was: event streams (they never
declare a length), range requests and 206 replies, media, and files that are
already encoded. Starlette's own ``GZipMiddleware`` is not used because it
also compresses video files and ranges and buffers streamed replies.
"""
from __future__ import annotations

import zlib

import anyio
from starlette.datastructures import Headers, MutableHeaders

COMPRESSIBLE_TYPES = frozenset({
    "application/json", "application/javascript", "text/javascript",
    "text/css", "text/html", "image/svg+xml",
})
MINIMUM_SIZE = 1024
# Levels above this cost much more time on a shared machine for a few percent.
LEVEL = 5
# A single body this large is compressed on a worker thread, not on the event loop.
THREAD_SIZE = 512 * 1024


def _compressor():
    return zlib.compressobj(LEVEL, zlib.DEFLATED, 31)  # 31: gzip framing


def _gzip(body: bytes) -> bytes:
    compressor = _compressor()
    return compressor.compress(body) + compressor.flush()


def _eligible(status: int, headers: Headers) -> bool:
    if status != 200 or "content-encoding" in headers or "content-range" in headers:
        return False
    if headers.get("content-type", "").split(";")[0].strip().lower() not in COMPRESSIBLE_TYPES:
        return False
    if "no-transform" in headers.get("cache-control", ""):
        return False
    length = headers.get("content-length", "")
    return length.isdigit() and int(length) >= MINIMUM_SIZE


def _encode_headers(start: dict, length: int | None) -> None:
    headers = MutableHeaders(raw=start["headers"])
    headers["content-encoding"] = "gzip"
    headers.add_vary_header("Accept-Encoding")
    del headers["content-length"]
    del headers["accept-ranges"]  # ranges would count the uncompressed bytes
    if length is not None:
        headers["content-length"] = str(length)
    etag = headers.get("etag")
    if etag and not etag.startswith("W/"):
        headers["etag"] = f"W/{etag}"  # same content, different bytes


class _Responder:
    """One response: decides at its start, then passes through or compresses."""

    def __init__(self, send) -> None:
        self._send = send
        self._start: dict | None = None  # held until the first body of an eligible reply
        self._compressor = None

    async def send(self, message: dict) -> None:
        kind = message["type"]
        if kind == "http.response.start":
            message["headers"] = list(message.get("headers", []))
            if _eligible(message["status"], Headers(raw=message["headers"])):
                self._start = message
                return
        elif kind == "http.response.body" and self._start is not None:
            await self._first_body(message)
            return
        elif kind == "http.response.body" and self._compressor is not None:
            await self._next_body(message)
            return
        elif self._start is not None:  # pathsend or another extension: leave the file alone
            start, self._start = self._start, None
            await self._send(start)
        await self._send(message)

    async def _first_body(self, message: dict) -> None:
        start, self._start = self._start, None
        body = message.get("body", b"")
        if not message.get("more_body", False):
            packed = await anyio.to_thread.run_sync(_gzip, body) if len(body) >= THREAD_SIZE else _gzip(body)
            _encode_headers(start, len(packed))
            await self._send(start)
            await self._send({**message, "body": packed})
            return
        self._compressor = _compressor()
        _encode_headers(start, None)
        await self._send(start)
        await self._next_body(message)

    async def _next_body(self, message: dict) -> None:
        packed = self._compressor.compress(message.get("body", b""))
        if not message.get("more_body", False):
            packed += self._compressor.flush()
        await self._send({**message, "body": packed})


class ResponseCompressionMiddleware:
    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or scope.get("method") == "HEAD":
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        if "range" in headers or "gzip" not in headers.get("accept-encoding", ""):
            await self.app(scope, receive, send)
            return
        await self.app(scope, receive, _Responder(send).send)


def install_response_compression(api) -> None:
    api.add_middleware(ResponseCompressionMiddleware)
