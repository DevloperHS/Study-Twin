"""Pure fold: one concept's attempts (oldest first) and beliefs in, mastery and state out.

No database here. Every rule is `core`'s: BKT for mastery, `concept_state` for the label.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime

from core.bkt import bkt_update, initial_mastery
from core.concept_state import concept_state
from core.schemas import BeliefRecord, ConceptState, Confidence

DIAGNOSTIC = "diagnostic"
PROVISIONAL_BELOW = 3  # fewer answers than this is an early estimate


TOPIC_TEST_PURPOSES = frozenset("ABC")
HIGH_EVIDENCE = 6


def is_provisional(evidence_count: int, non_diagnostic_count: int) -> bool:
    """An early estimate: only a diagnostic so far, or very few answers."""
    return evidence_count > 0 and (non_diagnostic_count == 0 or evidence_count < PROVISIONAL_BELOW)


def is_carried_forward(state: ConceptState, test_purposes: frozenset[str]) -> bool:
    """The topic test is finished (A, B and C answered) and the concept is still Shaky."""
    return state == ConceptState.SHAKY and TOPIC_TEST_PURPOSES <= test_purposes


def estimate_confidence(evidence_count: int, provisional: bool) -> str:
    if provisional or evidence_count == 0:
        return "low"
    return "high" if evidence_count >= HIGH_EVIDENCE else "medium"


def evidence_note(evidence_count: int, wrong_count: int, provisional: bool) -> str:
    """How much evidence the estimate rests on, in plain words. States counts, never a verdict."""
    if evidence_count == 0:
        return "No answers yet, so there is no estimate."
    if evidence_count == 1:
        detail = "which was wrong" if wrong_count else "which was right"
        note = f"Based on 1 answer, {detail}."
    elif wrong_count == 0:
        note = f"Based on {evidence_count} answers, all right."
    elif wrong_count == evidence_count:
        note = f"Based on {evidence_count} answers, all wrong."
    else:
        note = f"Based on {evidence_count} answers, {wrong_count} of them wrong."
    return f"{note} This is an early estimate and may change." if provisional else note


@dataclass(frozen=True, slots=True)
class AttemptFact:
    purpose: str  # "A", "B" or "C"
    correct: bool
    confidence: Confidence | None
    at: datetime
    context: str  # "diagnostic", "topic_test" or "review"


@dataclass(frozen=True, slots=True)
class Folded:
    mastery: float | None  # None until there is evidence
    evidence_count: int
    wrong_count: int
    non_diagnostic_count: int
    test_purposes: frozenset[str]  # purposes answered outside the diagnostic
    c_passed_at: datetime | None
    last_practised: datetime | None
    state: ConceptState

    @property
    def c_passed(self) -> bool:
        return self.c_passed_at is not None

    @property
    def provisional(self) -> bool:
        return is_provisional(self.evidence_count, self.non_diagnostic_count)


def fold_attempts(attempts: Sequence[AttemptFact], beliefs: Sequence[BeliefRecord]) -> Folded:
    mastery = initial_mastery()
    c_passed_at: datetime | None = None
    for a in attempts:
        mastery = bkt_update(mastery, a.correct, confidence=a.confidence or Confidence.FAIRLY_SURE)
        if a.purpose == "C":
            if not a.correct:
                c_passed_at = None
            elif c_passed_at is None:
                c_passed_at = a.at  # a run of passes starts here; later passes do not move it

    non_diagnostic = [a for a in attempts if a.context != DIAGNOSTIC]
    state = concept_state(
        mastery, len(attempts), c_passed_at, [a.at for a in attempts if a.correct], beliefs
    )
    return Folded(
        mastery=mastery if attempts else None,
        evidence_count=len(attempts),
        wrong_count=sum(not a.correct for a in attempts),
        non_diagnostic_count=len(non_diagnostic),
        test_purposes=frozenset(a.purpose for a in non_diagnostic),
        c_passed_at=c_passed_at,
        last_practised=attempts[-1].at if attempts else None,
        state=state,
    )
