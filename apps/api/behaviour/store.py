"""Read one student's behaviour events for a chapter. Reads only: the events are written by events_audit."""

import uuid

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from behaviour.chapters import CHAPTER_BOOKS
from behaviour.fold import EventFact
from db.models import LearningEvent
from db.scope import scoped


def read_student_events(session: Session, student_id: uuid.UUID) -> list[EventFact]:
    """All of the student's notes and quiz events in one read, oldest first. Split them with `split_by_chapter`."""
    stmt = scoped(
        select(LearningEvent.id, LearningEvent.type, LearningEvent.occurred_at, LearningEvent.details)
        .where(LearningEvent.type.in_(("notes_activity", "quiz_answered", "quiz_finished")))
        .order_by(LearningEvent.occurred_at, LearningEvent.id),
        LearningEvent, student_id)
    return [EventFact(r.id, r.type, r.occurred_at, r.details) for r in session.execute(stmt)]


def read_chapter_events(session: Session, student_id: uuid.UUID, chapter_id: str) -> list[EventFact]:
    book, _pages = CHAPTER_BOOKS[chapter_id]
    d = LearningEvent.details
    stmt = scoped(
        select(LearningEvent.id, LearningEvent.type, LearningEvent.occurred_at, LearningEvent.details).where(
            or_(
                and_(LearningEvent.type == "notes_activity", d["book"].astext == book),
                and_(LearningEvent.type.in_(("quiz_answered", "quiz_finished")), d["chapter_id"].astext == chapter_id),
            )
        ).order_by(LearningEvent.occurred_at, LearningEvent.id),
        LearningEvent, student_id)
    return [EventFact(r.id, r.type, r.occurred_at, r.details) for r in session.execute(stmt)]
