"""Request and response models. Responses never hold key material (see docs/specs/assessment.md)."""

import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from core.schemas import Confidence
from misconception.schemas import WalkView

Kind = Literal["diagnostic", "topic_test", "root_check"]


class _In(BaseModel):
    model_config = ConfigDict(extra="forbid")  # a student id (or anything else unknown) is refused


class NumericIn(_In):
    value: str = Field(min_length=1, max_length=40)
    unit: str | None = Field(default=None, max_length=30)


class AnswerIn(_In):
    question_id: uuid.UUID
    selected: list[str] = Field(max_length=5)
    confidence: Confidence
    response_ms: int | None = Field(default=None, ge=0, le=86_400_000)
    numeric: NumericIn | None = None


class SkipIn(_In):
    question_id: uuid.UUID


class DiagnosticStartIn(_In):
    chapter_id: str = Field(min_length=1, max_length=200)
    subject: str | None = Field(default=None, max_length=50)


class TestStartIn(_In):
    concept_ids: list[uuid.UUID] | None = Field(default=None, min_length=1, max_length=30)
    chapter_id: str | None = Field(default=None, min_length=1, max_length=200)
    subject: str | None = Field(default=None, max_length=50)

    @model_validator(mode="after")
    def _one_way_to_choose(self) -> "TestStartIn":
        if (self.concept_ids is None) == (self.chapter_id is None):
            raise ValueError("send either concept_ids or chapter_id")
        return self


class RootCheckStartIn(_In):
    concept_id: uuid.UUID


class FinishIn(_In):
    pass


class ConceptRef(BaseModel):
    id: uuid.UUID
    name: str


class Progress(BaseModel):
    done: int
    total: int


class NumericFlag(BaseModel):
    """The answer needs a number. Only the unit to expect is shown, never the value or the tolerance."""

    unit: str | None


class QuestionOut(BaseModel):
    """What a student may see before answering: no purpose, no key, no belief, no count of right options."""

    id: uuid.UUID
    concept_id: uuid.UUID
    concept_name: str
    kind: Literal["mcq", "msq"]
    stem: str
    options: list[dict[str, str]]
    position: int
    numeric: NumericFlag | None = None


class SkippedConcept(BaseModel):
    id: uuid.UUID
    name: str
    reason: str


class ConceptLink(BaseModel):
    concept_id: uuid.UUID
    name: str


class TopicConceptResult(BaseModel):
    concept_id: uuid.UUID
    name: str
    passed: bool
    state: str
    carried_forward: bool
    evidence_note: str
    text: str


class CarriedForward(BaseModel):
    concept_id: uuid.UUID
    name: str
    text: str


class TopicTestSummary(BaseModel):
    kind: Literal["topic_test"]
    text: str
    concepts: list[TopicConceptResult]
    carried_forward: list[CarriedForward]
    next_topic_open: bool
    next_topic: ConceptLink | None = None  # where "open the next topic" goes; null at the end of the line


class DiagnosticConceptResult(BaseModel):
    concept_id: uuid.UUID
    name: str
    state: str
    mastery: float | None
    evidence_note: str


class NotKnown(BaseModel):
    concept_id: uuid.UUID
    name: str
    text: str


class DiagnosticSummary(BaseModel):
    kind: Literal["diagnostic"]
    text: str
    provisional: bool
    concepts: list[DiagnosticConceptResult]
    not_known: list[NotKnown]


class RootCheckSummary(BaseModel):
    kind: Literal["root_check"]
    text: str
    complete: bool
    root: ConceptLink | None
    chain: list[ConceptLink]


RunSummary = Annotated[TopicTestSummary | DiagnosticSummary | RootCheckSummary, Field(discriminator="kind")]


class RunOut(BaseModel):
    id: uuid.UUID
    kind: Kind
    status: Literal["in_progress", "finished"]
    chapter_id: str | None
    concepts: list[ConceptRef]
    progress: Progress
    next_question: QuestionOut | None
    question_frequency: str
    notes: list[str]
    skipped_concepts: list[SkippedConcept]
    next_topic_open: bool
    summary: RunSummary | None
    walk: WalkView | None


class AnswerOut(BaseModel):
    """The only things an answer reveals: passed or not, and a coarse band."""

    passed: bool
    band: Literal["passed", "almost", "not_yet"]
    finished: bool
    progress: Progress


class SkipOut(BaseModel):
    finished: bool
    progress: Progress


class OpenRun(BaseModel):
    id: uuid.UUID
    kind: Kind
    chapter_id: str | None
    progress: Progress


class OpenRuns(BaseModel):
    runs: list[OpenRun]
