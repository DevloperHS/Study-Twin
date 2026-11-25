"""The only writer of `learning_events`. It INSERTs and SELECTs. Nothing here updates or deletes.

Other components call this inside their own `student_session`, so the event commits or rolls back
together with the change that caused it.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import insert, select
from sqlalchemy.orm import Session

from db.models import LearningEvent
from db.scope import scoped
from events_audit.events import EventBase


@dataclass(frozen=True)
class StoredEvent:
    id: int
    student_id: uuid.UUID
    type: str
    occurred_at: datetime
    concept_id: uuid.UUID | None
    session_id: uuid.UUID | None
    details: dict[str, Any]


def _insert_one(session: Session, student_id: uuid.UUID, event: EventBase) -> int:
    values: dict = {
        "student_id": student_id,
        "type": event.type,  # type: ignore[attr-defined]
        "concept_id": event.concept_id,
        "session_id": event.session_id,
        "details": event.details,
    }
    if event.occurred_at is not None:
        values["occurred_at"] = event.occurred_at
    return session.execute(insert(LearningEvent).values(**values).returning(LearningEvent.id)).scalar_one()


def _check_student(student_id: uuid.UUID) -> None:
    if not isinstance(student_id, uuid.UUID):
        raise TypeError("student_id must be the uuid.UUID of the signed-in student")


def record_event(session: Session, student_id: uuid.UUID, event: EventBase) -> int:
    """Append one event for `student_id`. Returns the event id."""
    _check_student(student_id)
    return _insert_one(session, student_id, event)


def record_events(session: Session, student_id: uuid.UUID, events: Sequence[EventBase]) -> list[int]:
    """Append events in order. Returns their ids in the same order."""
    _check_student(student_id)
    return [_insert_one(session, student_id, e) for e in events]


def list_events(
    session: Session,
    student_id: uuid.UUID,
    *,
    limit: int = 100,
    before_id: int | None = None,
    types: Sequence[str] | None = None,
) -> list[StoredEvent]:
    """This student's events, newest first."""
    stmt = scoped(select(LearningEvent), LearningEvent, student_id).order_by(LearningEvent.id.desc()).limit(limit)
    if before_id is not None:
        stmt = stmt.where(LearningEvent.id < before_id)
    if types:
        stmt = stmt.where(LearningEvent.type.in_(list(types)))
    return [
        StoredEvent(r.id, r.student_id, r.type, r.occurred_at, r.concept_id, r.session_id, r.details)
        for r in session.scalars(stmt)
    ]
