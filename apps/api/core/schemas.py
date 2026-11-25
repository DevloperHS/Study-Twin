"""Shared, frozen types used by other components."""

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Frozen(BaseModel):
    model_config = ConfigDict(frozen=True)


class ConceptState(StrEnum):
    NOT_SEEN = "not_seen"
    SHAKY = "shaky"
    UNDERSTOOD = "understood"
    SOLID = "solid"


class Confidence(StrEnum):
    GUESSING = "guessing"
    FAIRLY_SURE = "fairly_sure"
    CERTAIN = "certain"


class QuestionPurpose(StrEnum):
    A = "A"  # transfer (MCQ)
    B = "B"  # true grasp (MSQ)
    C = "C"  # misconception (MSQ)


class BeliefStatus(StrEnum):
    HYPOTHESIS = "hypothesis"
    CONFIRMED = "confirmed"
    RESOLVED = "resolved"
    CHALLENGED = "challenged"


class BKTParams(Frozen):
    p_init: float = Field(ge=0, le=1)
    p_learn: float = Field(ge=0, le=1)
    p_slip: float = Field(ge=0, le=1)
    p_guess: float = Field(ge=0, le=1)

    @model_validator(mode="after")
    def _slip_and_guess_leave_room(self) -> "BKTParams":
        if self.p_slip + self.p_guess >= 1:
            raise ValueError("p_slip + p_guess must be below 1")
        return self


DEFAULT_BKT = BKTParams(p_init=0.3, p_learn=0.15, p_slip=0.1, p_guess=0.2)


class Evidence(Frozen):
    """One graded answer, as the learner model sees it."""

    question_id: str
    concept_id: str
    purpose: QuestionPurpose
    correct: bool
    confidence: Confidence
    occurred_at: datetime
    belief_id: str | None = None  # wrong belief the chosen wrong option points to


class BeliefRecord(Frozen):
    belief_id: str
    status: BeliefStatus
    evidence_question_ids: frozenset[str] = frozenset()


class MemoryState(Frozen):
    stability_days: float = Field(gt=0)
    last_practised: datetime


class NumberMistakeKind(StrEnum):
    SIGN_ERROR = "sign_error"
    POWER_OF_TEN = "power_of_ten"  # also covers unit slips such as 1000
    OFF_BY_FACTOR = "off_by_factor"


class NumberMistake(Frozen):
    kind: NumberMistakeKind
    factor: float | None = None


class RootCauseResult(Frozen):
    root: str | None  # deepest failing prerequisite found so far
    chain: tuple[str, ...]  # concept -> ... -> root
    checked: tuple[str, ...]  # prerequisites with a test result, in walk order
    pending: tuple[str, ...]  # prerequisites that still need a test
    depth: int = Field(ge=0, le=3)

    @property
    def complete(self) -> bool:
        return not self.pending


class PrerequisiteStatus(Frozen):
    """What the learner model knows about one prerequisite of a topic being opened."""

    concept_id: str
    name: str
    state: ConceptState
    due: bool
    mastery: float = Field(ge=0, le=1)
    source_chapter: str | None = None  # where the student practised it
    wrong: int | None = Field(default=None, ge=0)  # wrong answers there
    total: int | None = Field(default=None, ge=0)  # questions answered there
    days_since_practice: int | None = Field(default=None, ge=0)


class Refresher(Frozen):
    concept_id: str
    reason: str  # the plain-words "Why this?"


class AttemptResult(Frozen):
    """Outcome of grading. Deliberately has no count of right options."""

    score: float = Field(ge=0, le=1)
    passed: bool
