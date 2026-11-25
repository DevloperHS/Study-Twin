"""The one place that reads and writes `misconceptions` rows.

Status changes are decided by `core.beliefs`; this module only feeds it the persisted state and
saves the answer. Rows are locked (`FOR UPDATE`) while changed, so two answers at once cannot lose one.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from common.errors import ApiError
from core import beliefs as core_beliefs
from core.schemas import BeliefRecord, BeliefStatus
from db.models import Concept, Misconception, Question
from db.scope import scoped
from misconception import rules
from misconception.schemas import BeliefItem, EvidenceOut

NUMBER_PREFIX = "number:"


def now_utc() -> datetime:
    return datetime.now(UTC)


def concept_of_question(session: Session, question_id: uuid.UUID) -> uuid.UUID:
    """The concept a question belongs to. Unapproved or unknown questions are not visible: 404."""
    concept_id = session.scalar(select(Question.concept_id).where(Question.id == question_id))
    if concept_id is None:
        raise ApiError(404, "question_not_found", "That question does not exist.")
    return concept_id


def _cycle(evidence: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The newest cycle of wrong answers, first entry per question. A pass closes a cycle; until a
    new wrong answer opens the next one, the closed cycle is still what the belief rests on."""
    current: dict[str, dict[str, Any]] = {}
    closed: dict[str, dict[str, Any]] = {}
    for entry in evidence:
        if entry["kind"] == "pass":
            closed, current = current, {}
        elif entry["kind"] == "wrong":
            current.setdefault(entry["question_id"], entry)
    return list(current.values() or closed.values())


def _record(row: Misconception) -> BeliefRecord:
    ids = frozenset(e["question_id"] for e in _cycle(row.evidence))
    return BeliefRecord(belief_id=row.belief_key, status=BeliefStatus(row.status), evidence_question_ids=ids)


def lock_row(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID, key: str) -> Misconception | None:
    stmt = select(Misconception).where(Misconception.concept_id == concept_id, Misconception.belief_key == key)
    return session.scalars(scoped(stmt.with_for_update(), Misconception, student_id)).first()


def apply_wrong(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID, key: str, belief: str,
                question_id: uuid.UUID, confidence: str, is_confirmation: bool, now: datetime) -> Misconception:
    """A wrong answer linked to `key`: create the hypothesis or move it on, then save."""
    session.execute(pg_insert(Misconception).values(
        student_id=student_id, concept_id=concept_id, belief_key=key, belief=belief,
        hypothesis=f"Possible belief (a hypothesis, not a verdict): {belief}",
    ).on_conflict_do_nothing(index_elements=["student_id", "concept_id", "belief_key"]))
    row = lock_row(session, student_id, concept_id, key)
    assert row is not None  # we just inserted it, or it was already there
    new = core_beliefs.record_wrong(_record(row) if row.evidence else None, key, str(question_id), is_confirmation)
    entry = {"kind": "wrong", "question_id": str(question_id), "confidence": str(confidence),
             "is_confirmation": is_confirmation, "at": now.isoformat()}
    row.evidence = [*row.evidence, entry]
    row.status = new.status.value
    row.confidence = rules.belief_confidence((e["confidence"], e["is_confirmation"]) for e in _cycle(row.evidence))
    row.updated_at = now
    session.flush()
    return row


def apply_pass(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID, key: str,
               question_id: uuid.UUID, now: datetime) -> Misconception | None:
    """A later question on the belief was passed. None when there is no belief to resolve."""
    row = lock_row(session, student_id, concept_id, key)
    if row is None:
        return None
    record = _record(row)
    new = core_beliefs.record_pass(record)
    if new.status != record.status:
        row.evidence = [*row.evidence, {"kind": "pass", "question_id": str(question_id), "at": now.isoformat()}]
        row.status = new.status.value
        row.updated_at = now
        session.flush()
    return row


def apply_challenge(session: Session, student_id: uuid.UUID, row_id: uuid.UUID, reason: str,
                    now: datetime) -> Misconception:
    stmt = select(Misconception).where(Misconception.id == row_id).with_for_update()
    row = session.scalars(scoped(stmt, Misconception, student_id)).first()
    if row is None:
        raise ApiError(404, "belief_not_found", "That item is not in your diagnosis.")
    row.status = core_beliefs.challenge(_record(row)).status.value
    row.evidence = [*row.evidence, {"kind": "challenge", "reason": reason, "at": now.isoformat()}]
    row.updated_at = now
    session.flush()
    return row


def to_item(row: Misconception, concept_name: str) -> BeliefItem:
    """The student-facing view of one row, with wording from `rules.wording`."""
    status = BeliefStatus(row.status)
    count = len(_cycle(row.evidence))
    return BeliefItem(
        id=row.id, kind="number_mistake" if row.belief_key.startswith(NUMBER_PREFIX) else "belief",
        concept_id=row.concept_id, concept_name=concept_name, belief=row.belief, status=status.value,
        confidence=row.confidence, evidence_count=count,
        evidence=[EvidenceOut(**e) for e in row.evidence],
        text=rules.wording(status, row.belief, count), can_challenge=status != BeliefStatus.CHALLENGED,
    )


def item_for(session: Session, row: Misconception) -> BeliefItem:
    name = session.scalar(select(Concept.name).where(Concept.id == row.concept_id)) or ""
    return to_item(row, name)
