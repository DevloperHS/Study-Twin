"""Typed errors. Callers catch `LLMError` and show the written lesson."""

from __future__ import annotations


class LLMError(Exception):
    """Base for every failure of the AI layer."""


class RateLimited(LLMError):
    """The provider kept answering HTTP 429 after all retries."""

    def __init__(self, message: str, *, attempts: int, retry_after: float | None = None):
        super().__init__(message)
        self.attempts = attempts
        self.retry_after = retry_after


class LLMTimeout(LLMError):
    """The provider did not answer in time."""


class LLMApiError(LLMError):
    """The provider answered with an error status."""

    def __init__(self, message: str, *, status: int):
        super().__init__(message)
        self.status = status


class ModelNotFound(LLMApiError):
    """The model id does not exist for this key (HTTP 404)."""


class LLMBadResponse(LLMError):
    """The reply was empty, blocked, not valid JSON, or the wrong shape."""


class LimitReached(LLMError):
    """A per-student or global limit stopped the call. Nothing was sent."""

    def __init__(self, kind: str, message: str, *, retry_after: float | None = None):
        super().__init__(message)
        self.kind = kind  # "student_daily" | "per_minute" | "daily_cap"
        self.retry_after = retry_after


class PrivacyViolation(LLMError):
    """The text holds an email address or phone number, so it was not sent."""

    def __init__(self, found: str):
        super().__init__(f"text contains a {found}; refusing to send it to the AI provider")
        self.found = found  # "email" or "phone", never the value itself
