"""review_result: update the forgetting state after a due item was practised."""

import uuid
from dataclasses import replace
from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from common.errors import ApiError
from core.forgetting import recall_probability, review
from core.schemas import Confidence
from db.models import LearningEvent, MasteryState, RevisionPlan
from db.scope import scoped
from revision.due import upsert_pending_plan
from revision.memory import (
    REVIEW_EVENT,
    REVIEW_SOURCE,
    difficulty_unit,
    load_practice,
    next_review_at,
)
from revision.reasons import why_text
from revision.schemas import ReviewOutcome


def review_result(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID, correct: bool,
                  confidence: Confidence | str, now: datetime) -> ReviewOutcome:
    """A correct review makes the memory last longer, a failure resets it. Persisted as a review event,
    the concept's last-practised time and the next pending revision plan."""
    # Two reviews of one concept at once must not both rewrite its pending plan.
    session.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"review:{student_id}:{concept_id}", 0))))
    practice = load_practice(session, student_id, {concept_id}).get(concept_id)
    if practice is None or practice.memory is None:
        raise ApiError(404, "not_found", "There is nothing to revise for this concept yet.")
    confidence = Confidence(confidence)
    memory = review(practice.memory, now, correct, difficulty_unit(practice.difficulty), confidence)

    session.add(LearningEvent(
        student_id=student_id, type=REVIEW_EVENT, occurred_at=now, concept_id=concept_id,
        details={"source": REVIEW_SOURCE, "correct": correct, "confidence": confidence.value}))
    session.execute(scoped(
        update(MasteryState).where(MasteryState.concept_id == concept_id), MasteryState, student_id
    ).values(last_practised_at=now, updated_at=now))
    session.execute(scoped(
        update(RevisionPlan).where(RevisionPlan.concept_id == concept_id, RevisionPlan.status == "pending"),
        RevisionPlan, student_id).values(status="done"))
    reviewed = replace(practice, memory=memory)
    upsert_pending_plan(session, student_id, reviewed, now, why_text(reviewed, now))

    return ReviewOutcome(
        concept_id=concept_id, stability_days=memory.stability_days, last_practised=memory.last_practised,
        next_review_at=next_review_at(memory), recall=recall_probability(memory, now))
