"""Record what answers say about wrong beliefs and number slips. Status rules live in core.

Every function takes an open `student_session` (row-level security on) and the student id from
the token. A wrong answer is only ever a hypothesis until a second, different question agrees.
"""

import uuid
from collections.abc import Iterable
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from core.number_mistakes import detect_number_mistakes
from core.schemas import Confidence, NumberMistake, NumberMistakeKind
from db.models import Report
from db.scope import scoped
from misconception import rules, store
from misconception.schemas import BeliefItem

NUMBER_BELIEFS = {
    NumberMistakeKind.SIGN_ERROR: "slips with the sign of a numeric answer",
    NumberMistakeKind.POWER_OF_TEN: "slips by a power of ten or a unit in a numeric answer",
    NumberMistakeKind.OFF_BY_FACTOR: "slips by a known factor in a numeric answer",
}


def record_wrong_option(session: Session, student_id: uuid.UUID, belief_id: str, question_id: uuid.UUID,
                        confidence: Confidence | str, is_confirmation: bool = False, *,
                        belief_text: str | None = None, now: datetime | None = None) -> BeliefItem:
    """A wrong option linked to the named belief `belief_id` (the key in the answer key).

    One wrong answer creates a hypothesis. Wrong on a confirmation question, or a second different
    question, confirms it. After Resolved, a wrong answer opens a fresh hypothesis.
    """
    concept_id = store.concept_of_question(session, question_id)
    row = store.apply_wrong(session, student_id, concept_id, belief_id, belief_text or rules.humanize_key(belief_id),
                            question_id, str(confidence), is_confirmation, now or store.now_utc())
    return store.item_for(session, row)


def record_belief_pass(session: Session, student_id: uuid.UUID, belief_id: str, question_id: uuid.UUID, *,
                       now: datetime | None = None) -> BeliefItem | None:
    """A later question on the same belief was passed. None when the student has no such belief."""
    concept_id = store.concept_of_question(session, question_id)
    row = store.apply_pass(session, student_id, concept_id, belief_id, question_id, now or store.now_utc())
    return store.item_for(session, row) if row else None


def challenge_belief(session: Session, student_id: uuid.UUID, belief_row_id: uuid.UUID, reason: str, *,
                     now: datetime | None = None) -> BeliefItem:
    """"I disagree": status Challenged, the reason is stored, and an open report flags it for a person."""
    row = store.apply_challenge(session, student_id, belief_row_id, reason, now or store.now_utc())
    flagged = select(Report.id).where(Report.target_type == "diagnosis", Report.target_id == row.id,
                                      Report.status == "open")
    if session.scalar(scoped(flagged, Report, student_id)) is None:
        message = f"Student disagrees with a diagnosis ({row.belief}): {reason}"
        session.add(Report(student_id=student_id, target_type="diagnosis", target_id=row.id, message=message[:2000]))
        session.flush()
    return store.item_for(session, row)


def check_number_mistake(session: Session, student_id: uuid.UUID, question_id: uuid.UUID, answer: float,
                         key: float, known_factors: Iterable[float] = (),
                         confidence: Confidence | str = Confidence.FAIRLY_SURE, *,
                         now: datetime | None = None) -> list[NumberMistake]:
    """Does a wrong numeric answer match a known slip? Each slip found is recorded as a pattern."""
    found = detect_number_mistakes(answer, key, known_factors)
    if found:
        concept_id = store.concept_of_question(session, question_id)
        when = now or store.now_utc()
        for mistake in found:
            store.apply_wrong(session, student_id, concept_id, f"{store.NUMBER_PREFIX}{mistake.kind.value}",
                              NUMBER_BELIEFS[mistake.kind], question_id, str(confidence), False, when)
    return found
