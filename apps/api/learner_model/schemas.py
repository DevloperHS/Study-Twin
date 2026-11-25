"""Inputs and outputs of the learner model."""

import uuid
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from core.schemas import ConceptState, Confidence

Context = Literal["diagnostic", "topic_test", "review"]
RESERVED_KEY = "_lm"  # where the learner model keeps its own facts inside `attempts.response`


class AttemptIn(BaseModel):
    """One graded answer, as the assessment component hands it over (grading already done by code)."""

    model_config = ConfigDict(frozen=True)

    attempt_id: uuid.UUID  # chosen by the caller; sending the same id again changes nothing
    question_id: uuid.UUID
    correct: bool
    score: float = Field(ge=0, le=1)
    response: dict[str, Any]
    confidence: Confidence | None = None
    response_ms: int | None = Field(default=None, ge=0)
    hints_used: int = Field(default=0, ge=0)
    session_id: uuid.UUID | None = None
    occurred_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    context: Context = "topic_test"

    @field_validator("response")
    @classmethod
    def _no_reserved_key(cls, value: dict[str, Any]) -> dict[str, Any]:
        if RESERVED_KEY in value:
            raise ValueError(f"the response may not use the key {RESERVED_KEY!r}")
        return value

    @field_validator("occurred_at")
    @classmethod
    def _timezone_aware(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            raise ValueError("occurred_at must include a timezone")
        return value


class ConceptStatus(BaseModel):
    concept_id: uuid.UUID
    slug: str
    name: str
    subject: str
    chapter: str
    mastery: float | None = Field(ge=0, le=1)  # null until the student has answered something
    state: ConceptState
    evidence_count: int
    wrong_count: int
    provisional: bool
    last_practised_at: datetime | None
    carried_forward: bool
    estimate_confidence: Literal["low", "medium", "high"]
    evidence_note: str


class BeliefOut(BaseModel):
    belief_key: str
    hypothesis: str  # always a hypothesis in words, never a verdict
    status: str
    confidence: float
    evidence_count: int


class ConceptDetail(ConceptStatus):
    beliefs: list[BeliefOut]


class MapOut(BaseModel):
    chapter_id: str | None
    concepts: list[ConceptStatus]
