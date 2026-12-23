"""Negated style words, the unconfigured text device, and truncated streams."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))

from services import director_pipeline, llm_service  # noqa: E402
from services.director.policies import is_illustrated_visual_style  # noqa: E402


@pytest.mark.parametrize("style", [
    "Not anime", "photoreal live action, not anime or cartoon", "cinematic, no anime, no comic book look",
    "non-anime, natural light", "without any cartoon feel", "realista, nada de anime ni dibujo", "sin animación",
])
def test_a_negated_style_word_does_not_make_it_illustrated(style):
    assert not is_illustrated_visual_style(style)


@pytest.mark.parametrize("style", [
    "anime", "anime, not photorealistic", "not anime, watercolor", "nothing but manga", "dibujo a tinta",
    "piano comic panels",
])
def test_an_asserted_style_word_still_counts(style):
    assert is_illustrated_visual_style(style)


class _Wgp:
    server_config = {"services": {"llm_provider": "local"}}


def test_an_unconfigured_director_uses_the_gpu_when_there_is_one(monkeypatch):
    monkeypatch.setattr(director_pipeline, "default_llm_device", lambda: "cuda")
    monkeypatch.setattr(director_pipeline, "_wgp", _Wgp())
    assert director_pipeline._director_resource_lanes({})["planning"].key == "local_gpu:0"
    assert director_pipeline._director_resource_lanes({"llm_device": "cpu"})["planning"].key != "local_gpu:0"


class _Stream:
    encoding = None

    def __init__(self, finish):
        self.chunks = [{"choices": [{"delta": {"content": '{"a":'}}]},
                       {"choices": [{"delta": {}, "finish_reason": finish}]}]

    def raise_for_status(self):
        pass

    def iter_lines(self, decode_unicode=False):
        yield from (f"data: {json.dumps(chunk)}" for chunk in self.chunks)
        yield "data: [DONE]"

    def close(self):
        pass


@pytest.fixture
def local_stream(monkeypatch):
    def use(finish):
        monkeypatch.setattr(llm_service.requests, "post", lambda *a, **k: _Stream(finish))
        monkeypatch.setattr(llm_service, "is_loaded", lambda: True)
        monkeypatch.setattr(llm_service, "_provider", "local")
        monkeypatch.setattr(llm_service, "_cancel_idle_timer", lambda: None)
        monkeypatch.setattr(llm_service, "_reset_idle_timer", lambda: None)

    return use


@pytest.mark.parametrize("name", ["local", "remote", "openai"])
def test_a_truncated_json_stream_is_reported(local_stream, monkeypatch, name):
    local_stream("length")
    monkeypatch.setattr(llm_service, "_provider", name)
    monkeypatch.setattr(llm_service, "_remote_url", "http://127.0.0.1:9")
    with pytest.raises(llm_service.LLMTruncatedResponse):
        llm_service.generate_streaming("p", json_schema={"type": "object"})
    assert llm_service.get_stream_status()["done"] is True


def test_truncated_prose_is_warned_about_and_returned(local_stream, capsys):
    local_stream("length")
    assert llm_service.generate_streaming("p") == '{"a":'
    assert "truncated" in capsys.readouterr().out
