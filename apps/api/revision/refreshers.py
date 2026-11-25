"""Future-topic refreshers: weak prerequisites of the topic being opened, at most 2 per study session."""

import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from common.errors import ApiError
from core.refresher import MAX_REFRESHERS, select_refreshers
from core.schemas import ConceptState, PrerequisiteStatus
from db.content import (
    LessonBlockView,
    get_approved_concept,
    list_approved_lesson_blocks,
    list_prerequisite_ids,
)
from db.models import Concept, LearningEvent, StudySession
from db.scope import scoped
from revision.memory import Practice, load_practice
from revision.schemas import RefresherItem, RefresherList

SHOWN_EVENT = "refresher_shown"
LESSON_REFERENCE = "lesson_reference"

_BLOCK_KIND = {
    "text": "short_explanation", "explanation": "short_explanation", "formula": "short_explanation",
    "short_explanation": "short_explanation", "diagram": "diagram", "example": "worked_example",
    "worked_example": "worked_example", "problem": "numerical_problem", "numerical": "numerical_problem",
    "numerical_problem": "numerical_problem",
}
_PREFER_FOR_SHAKY = ("worked_example", "short_explanation", "diagram", "numerical_problem")
_PREFER_FOR_DUE = ("numerical_problem", "short_explanation", "worked_example", "diagram")


def _pick_block(practice: Practice, blocks: list[LessonBlockView]) -> tuple[str, LessonBlockView | None]:
    by_kind: dict[str, LessonBlockView] = {}
    for block in blocks:  # lowest position first
        kind = _BLOCK_KIND.get(block.kind)
        if kind:
            by_kind.setdefault(kind, block)
    order = _PREFER_FOR_SHAKY if practice.state == ConceptState.SHAKY else _PREFER_FOR_DUE
    for kind in order:
        if kind in by_kind:
            return kind, by_kind[kind]
    return LESSON_REFERENCE, None


def _prerequisite_ids(session: Session, topic: uuid.UUID | str) -> list[uuid.UUID]:
    """Direct prerequisites of a concept, or of every concept in a chapter (outside the chapter itself)."""
    if isinstance(topic, uuid.UUID):
        if get_approved_concept(session, topic) is None:
            raise ApiError(404, "not_found", "That topic does not exist.")
        return list_prerequisite_ids(session, topic)
    in_chapter = list(session.scalars(select(Concept.id).where(Concept.chapter == topic, Concept.status == "approved")))
    if not in_chapter:
        raise ApiError(404, "not_found", "That topic does not exist.")
    found = {p for c in in_chapter for p in list_prerequisite_ids(session, c)}
    return sorted(found - set(in_chapter))


def _status(p: Practice, now: datetime) -> PrerequisiteStatus:
    return PrerequisiteStatus(
        concept_id=str(p.concept_id), name=p.name, state=ConceptState(p.state), due=p.is_due(now),
        mastery=p.mastery, source_chapter=p.chapter, wrong=p.wrong if p.total else None,
        total=p.total or None, days_since_practice=p.days_since_practice(now))


def refreshers_for_topic(session: Session, student_id: uuid.UUID, topic: uuid.UUID | str,
                         session_id: uuid.UUID, now: datetime) -> RefresherList:
    """Shaky or due prerequisites of `topic` (a concept id or a chapter name), at most 2 per study session.

    The cap is counted from refresher_shown events of the session, under a per-session lock, so
    repeated or concurrent calls cannot go past it. Refreshers already shown in this session are
    returned again without a new event. `session_id` must be one of the student's own sessions.
    """
    owned = session.scalar(scoped(select(StudySession.id).where(StudySession.id == session_id),
                                  StudySession, student_id))
    if owned is None:
        raise ApiError(404, "session_not_found", "That study session does not exist.")
    session.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"refreshers:{session_id}", 0))))

    shown_ids = set(session.scalars(scoped(
        select(LearningEvent.concept_id).where(LearningEvent.type == SHOWN_EVENT, LearningEvent.session_id == session_id),
        LearningEvent, student_id)))
    remaining = MAX_REFRESHERS - len(shown_ids)

    practice = load_practice(session, student_id, set(_prerequisite_ids(session, topic)))
    statuses = [_status(p, now) for p in practice.values()]
    again = select_refreshers([s for s in statuses if uuid.UUID(s.concept_id) in shown_ids], MAX_REFRESHERS)
    fresh = select_refreshers([s for s in statuses if uuid.UUID(s.concept_id) not in shown_ids], max(0, remaining))

    items = []
    for refresher, is_new in [(r, False) for r in again] + [(r, True) for r in fresh]:
        p = practice[uuid.UUID(refresher.concept_id)]
        kind, block = _pick_block(p, list_approved_lesson_blocks(session, p.concept_id))
        if is_new:
            session.add(LearningEvent(
                student_id=student_id, type=SHOWN_EVENT, occurred_at=now, concept_id=p.concept_id,
                session_id=session_id,
                details={"kind": kind, "block_id": str(block.id) if block else None, "topic": str(topic)[:100]}))
        items.append(RefresherItem(
            concept_id=p.concept_id, name=p.name, chapter=p.chapter, reason=refresher.reason, kind=kind,
            block_id=block.id if block else None, body=block.body if block else None))
    session.flush()
    return RefresherList(refreshers=items, remaining=max(0, remaining - len(fresh)))
