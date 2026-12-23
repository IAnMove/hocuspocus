"""Failures a text provider reports, shared by llm_service and its provider modules."""

from __future__ import annotations

from typing import Optional


class LLMTruncatedResponse(RuntimeError):
    """The model stopped at max_tokens: the text is cut, and a caller that asked for JSON cannot use it."""

    def __init__(self, provider: str, text: str) -> None:
        super().__init__(f"{provider} stopped at max_tokens: the response is truncated ({len(text)} chars). "
                         "Raise max_new_tokens or shorten the prompt.")
        self.provider, self.partial = provider, text


class LLMProviderError(RuntimeError):
    """A provider call failed: it answered with an error (``status`` is its HTTP status) or not at all.

    A ``RuntimeError`` subclass, so callers that already catch ``RuntimeError`` keep working;
    the HTTP routes use ``code`` to tell a rejected key from any other provider failure.
    """

    def __init__(self, message: str, *, status: Optional[int] = None) -> None:
        super().__init__(message)
        self.status = status

    @property
    def code(self) -> str:
        return "provider_auth_failed" if self.status in (401, 403) else "provider_failed"
