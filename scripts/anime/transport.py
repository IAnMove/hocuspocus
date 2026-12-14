"""Small, bounded loopback client for user-selected local inference servers."""
from __future__ import annotations

import json
import os
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class LocalAPI:
    def __init__(self, base: str, *, key_env="HOCUS_ANIME_LLM_KEY", timeout=600):
        url = urlsplit(base)
        if (url.scheme != "http" or url.hostname not in ("127.0.0.1", "localhost", "::1")
                or url.username is not None or url.query or url.fragment or url.port == 0
                or url.path.rstrip("/") not in ("", "/v1") or "\\" in base):
            raise ValueError("Use a local http://127.0.0.1:PORT or http://[::1]:PORT/v1 address")
        self.base = base.rstrip("/") + "/"
        self.key = os.environ.get(key_env, "")
        self.timeout = timeout
        self.opener = build_opener(ProxyHandler({}), _NoRedirect())

    def _read(self, path, body, limit):
        headers = {"Accept": "application/json", "Content-Type": "application/json"}
        if self.key:
            headers["Authorization"] = "Bearer " + self.key
        request = Request(self.base + path, data=body, headers=headers)
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                raw = response.read(limit + 1)
        except HTTPError as exc:
            raise RuntimeError(f"Local server returned HTTP {exc.code} for {path.split('?')[0]}") from exc
        except URLError as exc:
            raise RuntimeError(f"Could not reach the local server at {self.base}") from exc
        if len(raw) > limit:
            raise ValueError("Local response exceeded byte limit")
        return raw

    def post(self, path, payload):
        return json.loads(self._read(path, json.dumps(payload, allow_nan=False).encode(), 2 ** 20))
