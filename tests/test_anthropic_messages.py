"""Anthropic requests carry only what each model accepts, and failures are never empty text."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))

from services import llm_service  # noqa: E402

NEW_MODELS = ("claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5")
OLD_MODELS = ("claude-sonnet-4-6", "claude-haiku-4-5", "claude-haiku-4-5-20251001")
MESSAGES = [{"role": "system", "content": "rules"}, {"role": "user", "content": "hello"}]


class _Response:
    def __init__(self, status=200, body=None, events=()):
        self.status_code = status
        self.body = body if body is not None else {}
        self.events = events
        self.text = json.dumps(self.body)
        self.headers = {}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise llm_service.requests.exceptions.HTTPError(f"{self.status_code} error", response=self)

    def json(self):
        return self.body

    def iter_lines(self):
        for event in self.events:
            yield f"event: {event['type']}".encode()
            yield f"data: {json.dumps(event)}".encode()

    def close(self):
        pass


@pytest.fixture
def provider(monkeypatch):
    sent: list[dict] = []
    answer: list[_Response] = []

    def post(url, **kwargs):
        sent.append(kwargs["json"])
        return answer[0]

    monkeypatch.setattr(llm_service.requests, "post", post)
    monkeypatch.setattr(llm_service, "_reset_idle_timer", lambda: None)
    monkeypatch.setattr(llm_service, "_provider", "anthropic")
    monkeypatch.setattr(llm_service, "_api_key", "synthetic")
    monkeypatch.setattr(llm_service, "_model_id", "claude-sonnet-5-6")

    def use(response, model="claude-sonnet-5-6"):
        answer[:] = [response]
        monkeypatch.setattr(llm_service, "_model_id", model)
        return sent

    return use


def _reply(text="ok", stop="end_turn"):
    content = [{"type": "thinking", "thinking": "hmm"}]
    if text:
        content.append({"type": "text", "text": text})
    return _Response(body={"content": content, "stop_reason": stop, "usage": {}})


def _stream(text="ok", stop="end_turn", extra=()):
    events = [
        {"type": "message_start", "message": {"usage": {}}},
        {"type": "content_block_delta", "delta": {"type": "thinking_delta", "thinking": "hmm"}},
        {"type": "content_block_delta", "delta": {"type": "text_delta", "text": text}},
        *extra,
        {"type": "message_delta", "delta": {"stop_reason": stop}, "usage": {}},
    ]
    return _Response(events=events)


def _call(streaming, **kwargs):
    function = llm_service._generate_streaming_anthropic if streaming else llm_service._generate_anthropic
    return function(list(MESSAGES), 256, 0.7, 0.9, **kwargs)


@pytest.mark.parametrize("streaming", [False, True])
@pytest.mark.parametrize("model", NEW_MODELS)
def test_new_models_get_no_sampling_or_thinking_controls_and_room_to_think(provider, streaming, model):
    sent = provider(_stream() if streaming else _reply(), model)
    assert _call(streaming) == "ok"
    payload = sent[0]
    assert payload["model"] == model
    assert not {"temperature", "top_p", "top_k", "thinking", "tool_choice"} & payload.keys()
    assert payload["messages"][-1]["role"] == "user"
    assert payload["system"] == "rules"
    assert payload["max_tokens"] >= 256 + 8000


@pytest.mark.parametrize("model", OLD_MODELS)
def test_older_models_keep_temperature_alone(provider, model):
    sent = provider(_reply(), model)
    _call(False)
    assert sent[0]["model"] == model
    assert sent[0]["temperature"] == 0.7
    assert "top_p" not in sent[0]
    assert sent[0]["max_tokens"] == 256


@pytest.mark.parametrize("streaming", [False, True])
def test_an_http_error_is_raised_with_the_providers_message(provider, streaming):
    provider(_Response(401, {"type": "error", "error": {"type": "authentication_error", "message": "invalid x-api-key"}}))
    with pytest.raises(llm_service.LLMProviderError, match="invalid x-api-key") as failed:
        _call(streaming)
    assert failed.value.code == "provider_auth_failed"
    if streaming:
        assert llm_service.get_stream_status()["done"] is True


def test_an_sse_error_event_is_raised_not_returned_as_partial_text(provider):
    error = {"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}}
    provider(_stream("half", extra=[error]))
    with pytest.raises(llm_service.LLMProviderError, match="Overloaded"):
        _call(True)


@pytest.mark.parametrize("streaming", [False, True])
def test_a_refusal_is_an_error(provider, streaming):
    provider(_stream("", "refusal") if streaming else _reply("", "refusal"))
    with pytest.raises(llm_service.LLMProviderError, match="declined"):
        _call(streaming)


@pytest.mark.parametrize("streaming", [False, True])
def test_truncation_raises_for_json_or_empty_text_and_warns_otherwise(provider, streaming, capsys):
    def reply(text):
        return _stream(text, "max_tokens") if streaming else _reply(text, "max_tokens")

    provider(reply('{"a":'))
    with pytest.raises(llm_service.LLMTruncatedResponse):
        _call(streaming, json_expected=True)
    provider(reply(""))
    with pytest.raises(llm_service.LLMTruncatedResponse):
        _call(streaming)
    provider(reply("cut prose"))
    assert _call(streaming) == "cut prose"
    assert "truncated" in capsys.readouterr().out


def test_the_model_list_has_the_current_ids():
    listed = [m["id"] for m in llm_service.get_available_models("anthropic", api_key="synthetic")
              if m["provider"] == "anthropic"]
    assert set(listed) == {"claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5",
                           "claude-sonnet-4-6", "claude-haiku-4-5"}
