"""Open a CivitAI download without handing the API key to any other host."""

from __future__ import annotations

import re
from urllib.parse import parse_qs, urljoin, urlparse

import requests

_REDIRECTS = frozenset({301, 302, 303, 307, 308})
_MAX_REDIRECTS = 10


def is_civitai_host(url: str) -> bool:
    """True for HTTPS on civitai.com or one of its subdomains."""
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    return parsed.scheme == "https" and (host == "civitai.com" or host.endswith(".civitai.com"))


def redact(url: str) -> str:
    """The URL with any ``token`` value hidden, for log lines."""
    return re.sub(r"([?&]token=)[^&#]*", r"\1***", url)


def _with_key(url: str, headers: dict, api_key: str) -> tuple[str, dict]:
    """Add the key for one hop, only on a CivitAI host and only if the URL has no token of its own.

    The query token is how auth reaches the download endpoint; a URL that already
    carries one is trusted as it is, because a second token answers HTTP 500.
    """
    if not api_key or not is_civitai_host(url) or parse_qs(urlparse(url).query).get("token"):
        return url, headers
    separator = "&" if "?" in url else "?"
    return f"{url}{separator}token={api_key}", {**headers, "Authorization": f"Bearer {api_key}"}


def open_download(url: str, headers: dict, api_key: str, *, get=None):
    """Streamed GET that follows redirects itself and decides about the key at every hop."""
    get = get or requests.get
    for _hop in range(_MAX_REDIRECTS + 1):
        hop_url, hop_headers = _with_key(url, headers, api_key)
        response = get(hop_url, headers=hop_headers, stream=True, timeout=30, allow_redirects=False)
        location = response.headers.get("location") if response.status_code in _REDIRECTS else None
        if not location:
            return response
        response.close()
        url = urljoin(hop_url, location)
    raise RuntimeError("CivitAI download redirected too many times")
