"""Due today, the plan rows behind it, and "Why this?"."""

import uuid
from datetime import datetime, timedelta

from sqlalchemy import text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from common.errors import ApiError
from core.schemas import ConceptState
from db.models import RevisionPlan
from revision.memory import Practice, load_practice, next_review_at
from revision.reasons import why_text
from revision.schemas import DueItem, Why, WhyEvidence


def upsert_pending_plan(session: Session, student_id: uuid.UUID, p: Practice, now: datetime, reason: str) -> tuple[
        datetime, datetime]:
    """One pending plan per concept: its review window, priority and reason."""
    assert p.memory is not None and p.recall(now) is not None
    due_from = next_review_at(p.memory)
    due_until = max(due_from, now) + timedelta(days=1)
    values = {"due_from": due_from, "due_until": due_until, "priority": 1 - p.recall(now), "reason": reason}
    session.execute(
        insert(RevisionPlan)
        .values(student_id=student_id, concept_id=p.concept_id, status="pending", **values)
        .on_conflict_do_update(
            index_elements=["student_id", "concept_id"], index_where=text("status = 'pending'"), set_=values)
    )
    return due_from, due_until


def why(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID, now: datetime) -> Why:
    """The evidence behind a due item or refresher. 404 unless the concept is shaky or due."""
    p = load_practice(session, student_id, {concept_id}).get(concept_id)
    if p is None or not (p.state == ConceptState.SHAKY or p.is_due(now)):
        raise ApiError(404, "not_found", "There is nothing to explain for this item.")
    return Why(
        item_id=concept_id, concept_id=concept_id, name=p.name, reason=why_text(p, now),
        evidence=WhyEvidence(
            wrong=p.wrong, total=p.total, chapter=p.chapter, days_since_practice=p.days_since_practice(now),
            recall=p.recall(now), state=p.state))


def due_today(session: Session, student_id: uuid.UUID, now: datetime) -> list[DueItem]:
    """Practised concepts whose recall is below the threshold, weakest first."""
    items = []
    for p in load_practice(session, student_id).values():
        if not p.is_due(now):
            continue
        reason = why_text(p, now)
        due_from, due_until = upsert_pending_plan(session, student_id, p, now, reason)
        recall = p.recall(now)
        items.append(DueItem(
            concept_id=p.concept_id, name=p.name, chapter=p.chapter, subject=p.subject, state=p.state,
            recall=recall, priority=1 - recall, reason=reason, due_from=due_from, due_until=due_until))
    return sorted(items, key=lambda i: (i.recall, str(i.concept_id)))
