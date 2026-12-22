"""Anthropic Messages API: the model list, what each request may carry, and how a reply ends.

llm_service sends the requests over raw HTTP; this module holds the rules.
"""

from __future__ import annotations

import json

from .llm_errors import LLMProviderError, LLMTruncatedResponse

URL = "https://api.anthropic.com/v1/messages"

MODELS = (
    ("claude-sonnet-5-6", "Claude Sonnet 5.6"),
    ("claude-opus-5-6", "Claude Opus 5.6"),
    ("claude-haiku-5-5", "Claude Haiku 5.5"),
    ("claude-sonnet-4-6", "Claude Sonnet 4.6"),
    ("claude-haiku-4-5", "Claude Haiku 4.5"),
)

# Models that still take a temperature and do not think unless asked. Matched by
# prefix, so a saved dated id keeps working. Every other id gets no sampling
# parameters: the current models answer 400 to them.
_SAMPLING_PREFIXES = ("claude-sonnet-4-6", "claude-haiku-4-5")

# The current models think by default and thinking counts towards max_tokens,
# so the caller's answer budget gets this much on top.
THINKING_HEADROOM = 16000


def build_payload(model: str, messages: list, max_tokens: int, temperature: float, *, stream: bool) -> dict:
    """The request body. ``temperature`` and ``top_p`` are never sent together."""
    system = "".join(m["content"] for m in messages if m["role"] == "system")
    payload = {"model": model, "messages": [m for m in messages if m["role"] != "system"]}
    if model.startswith(_SAMPLING_PREFIXES):
        payload["temperature"] = min(temperature, 1.0)
        payload["max_tokens"] = max_tokens
    else:
        payload["max_tokens"] = max_tokens + THINKING_HEADROOM
    if system:
        payload["system"] = system
    if stream:
        payload["stream"] = True
    return payload


def raise_for_status(response) -> None:
    """Turn an HTTP error into LLMProviderError with Anthropic's own message."""
    status = response.status_code
    if status < 400:
        return
    try:
        detail = response.json()["error"]["message"]
    except (ValueError, KeyError, TypeError):
        detail = str(getattr(response, "text", ""))[:300]
    raise LLMProviderError(f"Anthropic answered HTTP {status}: {detail}", status=status)


def text_of(data: dict) -> str:
    """Only the text blocks; thinking blocks may come first."""
    return "".join(block.get("text", "") for block in data.get("content", []) if block.get("type") == "text")


def stream_events(lines):
    """Parsed ``data:`` events of an SSE reply. An ``error`` event raises."""
    for line in lines:
        text = line.decode("utf-8", errors="replace") if line else ""
        if not text.startswith("data: "):
            yield {}
            continue
        try:
            event = json.loads(text[6:])
        except json.JSONDecodeError:
            event = {}
        if event.get("type") == "error":
            error = event.get("error") or {}
            raise LLMProviderError(f"Anthropic stream failed: {error.get('type', 'error')}: {error.get('message', '')}")
        yield event


def check_stop(stop_reason, text: str, *, json_expected: bool) -> None:
    """A declined or unusable reply raises; a cut prose reply is only warned about."""
    if stop_reason == "refusal":
        raise LLMProviderError("Anthropic declined the request (stop_reason: refusal).")
    if stop_reason != "max_tokens":
        return
    print(f"[LLM] WARNING: Anthropic stopped at max_tokens ({len(text)} chars): the response is truncated")
    if json_expected or not text.strip():
        raise LLMTruncatedResponse("Anthropic", text)
