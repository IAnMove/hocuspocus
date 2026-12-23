"""The CivitAI API key goes to CivitAI and nowhere else, including after a redirect."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))

from services import civitai, civitai_http  # noqa: E402

KEY = "synthetic-key"


class _Response:
    def __init__(self, status: int = 200, location: str = "") -> None:
        self.status_code = status
        self.headers = {"location": location} if location else {}

    def close(self) -> None:
        pass


def _getter(*responses):
    calls: list[tuple[str, dict]] = []
    queue = list(responses)

    def get(url, *, headers, **kwargs):
        calls.append((url, dict(headers)))
        assert kwargs["allow_redirects"] is False
        return queue.pop(0)

    return get, calls


def _carries_key(call) -> bool:
    url, headers = call
    return KEY in url or "Authorization" in headers


@pytest.mark.parametrize("url", [
    "https://civitai.com/api/download/models/1",
    "https://www.civitai.com/api/download/models/1",
    "https://cdn.civitai.com/file",
])
def test_civitai_hosts_get_the_key(url):
    get, calls = _getter(_Response())
    civitai_http.open_download(url, {}, KEY, get=get)
    assert KEY in calls[0][0]
    assert calls[0][1]["Authorization"] == f"Bearer {KEY}"


@pytest.mark.parametrize("url", [
    "https://files.example.org/model",
    "https://civitai.com.example.org/model",
    "https://example.org/civitai.com/model",
    "http://civitai.com/api/download/models/1",
])
def test_other_hosts_and_plain_http_never_get_it(url):
    get, calls = _getter(_Response())
    civitai_http.open_download(url, {}, KEY, get=get)
    assert not _carries_key(calls[0])


def test_a_redirect_to_another_host_drops_the_key():
    get, calls = _getter(
        _Response(307, "https://storage.example.org/signed?sig=1"), _Response())
    response = civitai_http.open_download("https://civitai.com/api/download/models/1", {}, KEY, get=get)
    assert response.status_code == 200
    assert _carries_key(calls[0])
    assert calls[1][0] == "https://storage.example.org/signed?sig=1"
    assert not _carries_key(calls[1])


def test_a_url_with_its_own_token_is_not_given_a_second_one():
    get, calls = _getter(_Response())
    civitai_http.open_download("https://civitai.com/x?token=theirs", {}, KEY, get=get)
    assert calls[0] == ("https://civitai.com/x?token=theirs", {})


def test_tokens_are_hidden_from_the_log():
    assert civitai_http.redact("https://civitai.com/x?a=1&token=secret") == "https://civitai.com/x?a=1&token=***"


# urlparse reads civitai.com here; requests connects to evil.example.
DISGUISED = "https://evil.example\\@civitai.com/api/download/models/1"


@pytest.mark.parametrize("url", [
    DISGUISED,
    "https://user@civitai.com/file",
    "https://evil.example@civitai.com/file",
    "https://civitai.com/\r\nfile",
    "https://evil.example%2F.civitai.com/file",
    "file:///etc/hosts",
    "https://127.0.0.1/file",
    "https://localhost/file",
])
def test_a_disguised_or_internal_url_is_never_requested(url):
    get, calls = _getter(_Response())
    with pytest.raises(ValueError):
        civitai_http.open_download(url, {}, KEY, get=get)
    assert calls == []
    assert not civitai._is_safe_civitai_url(url)


@pytest.mark.parametrize("location", [
    DISGUISED, "https://user@evil.example/x", "\\\\evil.example/x", "http://127.0.0.1/x",
])
def test_a_disguised_redirect_is_not_followed(location):
    get, calls = _getter(_Response(302, location), _Response())
    with pytest.raises(ValueError):
        civitai_http.open_download("https://civitai.com/api/download/models/1", {}, KEY, get=get)
    assert [url.split("?")[0] for url, _ in calls] == ["https://civitai.com/api/download/models/1"]


@pytest.mark.parametrize("location", [
    "https://civitai-delivery-worker-prod.5ac0637cfd0766c97916cefa3764fbdf.r2.cloudflarestorage.com/m?X-Amz-Signature=a%20b",
    "/api/download/next",
])
def test_the_storage_redirects_still_work(location):
    get, calls = _getter(_Response(307, location), _Response())
    assert civitai_http.open_download("https://civitai.com/a", {}, KEY, get=get).status_code == 200
    assert _carries_key(calls[1]) == location.startswith("/")
