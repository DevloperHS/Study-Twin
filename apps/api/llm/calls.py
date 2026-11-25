"""AI call log. One record per model call. No prompt text, no responses, no personal data."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Literal, Protocol

Outcome = Literal["ok", "rate_limited", "timeout", "api_error", "bad_response"]


@dataclass(frozen=True)
class AICallRecord:
    model: str  # the id we asked for
    model_version: str | None  # the version the provider reports, when it does
    purpose: str  # "explain", "feedback", "content_draft", "embed_search", ...
    anon_id: str | None  # anonymous id only
    input_tokens: int = 0
    output_tokens: int = 0
    outcome: Outcome = "ok"
    cost: float = 0.0  # free tier
    occurred_at: datetime = field(default_factory=lambda: datetime.now(UTC))


class AICallSink(Protocol):
    """The database sink is wired by the integration step."""

    def record(self, call: AICallRecord) -> None: ...


class InMemoryAICallSink:
    def __init__(self) -> None:
        self.records: list[AICallRecord] = []

    def record(self, call: AICallRecord) -> None:
        self.records.append(call)
