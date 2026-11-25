"""Response models. All wording comes from `rules.wording`, never from the AI."""

import uuid
from typing import Literal

from pydantic import BaseModel, Field


class EvidenceOut(BaseModel):
    kind: Literal["wrong", "pass", "challenge"]
    question_id: uuid.UUID | None = None
    confidence: str | None = None  # how sure the student said they were
    is_confirmation: bool | None = None
    reason: str | None = None  # the student's words when they disagreed
    at: str


class BeliefItem(BaseModel):
    """A wrong belief or a number-mistake pattern: always a status, evidence and confidence."""

    id: uuid.UUID
    kind: Literal["belief", "number_mistake"]
    concept_id: uuid.UUID
    concept_name: str
    belief: str
    status: Literal["hypothesis", "confirmed", "resolved", "challenged"]
    confidence: float
    evidence_count: int
    evidence: list[EvidenceOut]
    text: str
    can_challenge: bool


class WeakEvidence(BaseModel):
    question_id: uuid.UUID
    at: str
    confidence: str | None = None


class WeakConcept(BaseModel):
    concept_id: uuid.UUID
    name: str
    chapter: str
    state: str
    mastery: float
    confidence: float
    evidence_count: int
    evidence: list[WeakEvidence]
    text: str


class DiagnosisOut(BaseModel):
    weak_concepts: list[WeakConcept]
    wrong_beliefs: list[BeliefItem]
    number_mistakes: list[BeliefItem]


class ChallengeIn(BaseModel):
    reason: str = Field(min_length=1, max_length=1000)


class ConceptRef(BaseModel):
    concept_id: uuid.UUID
    name: str


class WalkView(BaseModel):
    walk_id: uuid.UUID
    concept_id: uuid.UUID
    concept_name: str
    complete: bool
    root: ConceptRef | None
    chain: list[ConceptRef]  # concept -> ... -> likely root
    checked: list[ConceptRef]
    pending: list[ConceptRef]  # prerequisites that still need a short targeted check
    depth: int
    choice: Literal["fix_root_now", "carry_on"] | None
    message: str


class ChoiceIn(BaseModel):
    choice: Literal["fix_root_now", "carry_on"]
