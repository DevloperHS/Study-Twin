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
        """An early estimate: only a diagnostic so far, or very few answers."""
        return self.evidence_count > 0 and (
            self.non_diagnostic_count == 0 or self.evidence_count < PROVISIONAL_BELOW
        )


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
