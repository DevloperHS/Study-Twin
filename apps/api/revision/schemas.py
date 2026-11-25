"""Request and response models."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from core.schemas import Confidence


class _Out(BaseModel):
    model_config = ConfigDict(frozen=True)


class DueItem(_Out):
    concept_id: uuid.UUID
    name: str
    chapter: str
    subject: str
    state: str
    recall: float
    priority: float
    reason: str
    due_from: datetime
    due_until: datetime


class DueList(_Out):
    items: list[DueItem]


class RefresherItem(_Out):
    concept_id: uuid.UUID
    name: str
    chapter: str
    reason: str
    kind: str  # short_explanation | diagram | worked_example | numerical_problem | lesson_reference
    block_id: uuid.UUID | None
    body: str | None


class RefresherList(_Out):
    refreshers: list[RefresherItem]
    remaining: int  # refreshers this session can still show


class MissedQuestion(_Out):
    question_id: uuid.UUID
    concept_id: uuid.UUID
    concept: str
    stem: str
    last_attempted_at: datetime


class LowMasteryConcept(_Out):
    concept_id: uuid.UUID
    name: str
    state: str
    mastery: float


class ChapterNote(_Out):
    note_id: uuid.UUID
    concept_id: uuid.UUID | None
    selected_text: str
    note_text: str
    created_at: datetime


class RepeatingBelief(_Out):
    concept_id: uuid.UUID
    concept: str
    belief: str
    status: str
    evidence_count: int


class ChapterSet(_Out):
    chapter: str
    missed_questions: list[MissedQuestion]
    low_mastery: list[LowMasteryConcept]
    notes: list[ChapterNote]
    repeating_beliefs: list[RepeatingBelief]


class WhyEvidence(_Out):
    wrong: int
    total: int
    chapter: str
    days_since_practice: int | None
    recall: float | None
    state: str


class Why(_Out):
    item_id: uuid.UUID
    concept_id: uuid.UUID
    name: str
    reason: str
    evidence: WhyEvidence


class ReviewBody(BaseModel):
    concept_id: uuid.UUID
    correct: bool
    confidence: Confidence


class ReviewOutcome(_Out):
    concept_id: uuid.UUID
    stability_days: float
    last_practised: datetime
    next_review_at: datetime
    recall: float
