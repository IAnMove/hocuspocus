"""Answer 400 when a route that reads its JSON body by hand cannot use it.

Many routes call ``await request.json()`` and then ``.get``: a body that is not
JSON, or is not an object, used to end as a 500. Such a request still reaches its
route (a declared model answers 422 by itself, and some routes accept a list);
only a failure with status 500 is turned into a 400.
"""

from __future__ import annotations

import json

from starlette.responses import JSONResponse

_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _is_json_request(scope) -> bool:
    if scope.get("type") != "http" or scope.get("method") not in _METHODS:
        return False
    content_type = dict(scope.get("headers") or []).get(b"content-type", b"")
    return content_type.split(b";", 1)[0].strip().lower() == b"application/json"


async def _read_body(receive) -> tuple[dict, bytes]:
    """The whole body and the one message that replays it (or the disconnect that cut it)."""
    chunks = []
    while True:
        message = await receive()
        if message.get("type") != "http.request":
            return message, b""
        chunks.append(message.get("body", b""))
        if not message.get("more_body"):
            body = b"".join(chunks)
            return {"type": "http.request", "body": body, "more_body": False}, body


class MalformedJsonMiddleware:
    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if not _is_json_request(scope):
            await self.app(scope, receive, send)
            return
        first, body = await _read_body(receive)
        pending = [first]

        async def replay():
            return pending.pop() if pending else await receive()

        await self._run(scope, replay, send, body)

    async def _run(self, scope, receive, send, body: bytes) -> None:
        """Run the route; only a failure makes the body worth parsing."""
        started = False
        refusal = None

        async def guarded_send(message) -> None:
            nonlocal started, refusal
            if message["type"] == "http.response.start":
                started = True
                refusal = _problem(body) if message["status"] == 500 else None
                if refusal:
                    await _refuse(refusal, scope, receive, send)
            if not refusal:
                await send(message)

        try:
            await self.app(scope, receive, guarded_send)
        except Exception as error:
            problem = None if started else _problem(body)
            if problem is None:
                raise
            print(f"[API] {scope.get('path')}: {problem} ({type(error).__name__}: {error})")
            await _refuse(problem, scope, receive, send)


def _problem(body: bytes) -> str | None:
    """Why a route that expects a JSON object cannot use ``body``, or None."""
    try:
        parsed = json.loads(body) if body else {}
    except ValueError:
        return "The request body is not valid JSON."
    return None if isinstance(parsed, dict) else "The request body must be a JSON object."


async def _refuse(problem: str, scope, receive, send) -> None:
    await JSONResponse({"detail": problem}, status_code=400)(scope, receive, send)
