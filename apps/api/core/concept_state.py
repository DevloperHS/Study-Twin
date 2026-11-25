"""The concept state rule (PRD 2.4)."""

from collections.abc import Iterable
from datetime import datetime, timedelta

from core.beliefs import blocks_understanding
from core.schemas import BeliefRecord, ConceptState

UNDERSTOOD_MASTERY = 0.8
MIN_REVIEW_GAP = timedelta(days=2)


def concept_state(
    mastery: float,
    evidence_count: int,
    c_passed_at: datetime | None,
    review_pass_times: Iterable[datetime],
    beliefs: Iterable[BeliefRecord],
) -> ConceptState:
    """State from the evidence. Labels are never permanent: call again on new evidence.

    c_passed_at: when the misconception question (C) was passed, or None.
    review_pass_times: times the student passed this concept in a later review.
    """
    if evidence_count <= 0:
        return ConceptState.NOT_SEEN
    if blocks_understanding(beliefs):
        return ConceptState.SHAKY
    if mastery < UNDERSTOOD_MASTERY or c_passed_at is None:
        return ConceptState.SHAKY
    if any(t >= c_passed_at + MIN_REVIEW_GAP for t in review_pass_times):
        return ConceptState.SOLID
    return ConceptState.UNDERSTOOD
