"""Open a CivitAI download without handing the API key to any other host."""

from __future__ import annotations

import re
from urllib.parse import parse_qs, urljoin, urlparse

import requests
from urllib3.util import parse_url

_REDIRECTS = frozenset({301, 302, 303, 307, 308})
_MAX_REDIRECTS = 10
_HOST_NAME = re.compile(r"[a-z0-9._-]+")
_NUMERIC_LABEL = re.compile(r"0x[0-9a-f]*|[0-9]+")


def has_unsafe_characters(text: str) -> bool:
    """A backslash or a control character: URL readers disagree on what such a text means."""
    return any(char == "\\" or ord(char) < 32 or ord(char) == 127 for char in text)


def read_url(url: str) -> tuple[str, str] | None:
    """(scheme, host) as ``requests`` will connect, or None for a URL that must not be requested.

    The one host reader for CivitAI downloads. It uses urllib3's parser, the one
    ``requests`` uses, because ``urllib.parse`` reads another host out of
    ``https://other.example\\@civitai.com/``. Refused: backslashes, control
    characters, user info, anything but http(s) and hosts that are not plain names.
    """
    if not isinstance(url, str) or has_unsafe_characters(url):
        return None
    try:
        parsed = parse_url(url)
    except ValueError:
        return None
    scheme, host = (parsed.scheme or "").lower(), (parsed.host or "").lower()
    if scheme not in ("http", "https") or parsed.auth is not None or not _HOST_NAME.fullmatch(host):
        return None
    return scheme, host


def _is_internal(host: str) -> bool:
    """localhost or a numeric address in any spelling; a download never needs one."""
    name = host.rstrip(".")
    return name == "localhost" or name.endswith(".localhost") or bool(_NUMERIC_LABEL.fullmatch(name.split(".")[-1]))


def is_civitai_host(url: str) -> bool:
    """True for HTTPS on civitai.com or one of its subdomains."""
    scheme, host = read_url(url) or ("", "")
    return scheme == "https" and (host == "civitai.com" or host.endswith(".civitai.com"))


def _require_safe(url: str) -> None:
    """Every hop, as it is about to be requested."""
    target = read_url(url)
    if target is None or _is_internal(target[1]):
        raise ValueError("CivitAI download refused: the URL is not a safe web address")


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
        _require_safe(hop_url)
        response = get(hop_url, headers=hop_headers, stream=True, timeout=30, allow_redirects=False)
        location = response.headers.get("location") if response.status_code in _REDIRECTS else None
        if not location:
            return response
        response.close()
        if has_unsafe_characters(location):
            raise ValueError("CivitAI download refused: the redirect is not a safe web address")
        url = urljoin(hop_url, location)
    raise RuntimeError("CivitAI download redirected too many times")
