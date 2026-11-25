"""Study timer (PRD 2.9). Signals only: how long the timer ran, and whether the session was finished
or interrupted. It never infers attention or ability.

All time comes from the server clock. `study_sessions.active_seconds` holds the time banked so far;
`events_audit.session_clock.running_since` marks when the timer last started running (null when
paused or ended). Running time is capped at the plan, which is at most 60 minutes.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from common.errors import ApiError
from db.models import StudySession
from db.scope import scoped
from events_audit import tables as t
from events_audit.events import SessionEnded, SessionStarted
from events_audit.store import record_event

MAX_MINUTES = 60
OPEN = ("active", "paused")


class SessionView(BaseModel):
    id: uuid.UUID
    goal: str | None
    planned_minutes: int
    status: str
    started_at: datetime
    ended_at: datetime | None
    active_seconds: int  # time the timer was running. Not a measure of attention.
    remaining_seconds: int


def cap_seconds(planned_minutes: int) -> int:
    return min(planned_minutes, MAX_MINUTES) * 60


def banked_seconds(active_seconds: int, running_since: datetime | None, now: datetime, cap: int) -> int:
    """Banked time plus the current run (whole seconds), never above the cap, never going back."""
    run = 0 if running_since is None else max(0, int((now - running_since).total_seconds()))
    return min(cap, active_seconds + run)


def _set_clock(s: Session, student_id: uuid.UUID, session_id: uuid.UUID, running_since: datetime | None) -> None:
    s.execute(
        pg_insert(t.session_clock)
        .values(session_id=session_id, student_id=student_id, running_since=running_since)
        .on_conflict_do_update(index_elements=[t.session_clock.c.session_id], set_={"running_since": running_since})
    )


def _view(row: StudySession, running_since: datetime | None, now: datetime) -> SessionView:
    cap = cap_seconds(row.planned_minutes)
    live = banked_seconds(row.active_seconds, running_since if row.status == "active" else None, now, cap)
    return SessionView(
        id=row.id, goal=row.goal, planned_minutes=row.planned_minutes, status=row.status,
        started_at=row.started_at, ended_at=row.ended_at, active_seconds=live, remaining_seconds=cap - live,
    )


def _finish(
    s: Session, student_id: uuid.UUID, row: StudySession, status: str, active: int, at: datetime
) -> None:
    row.status, row.active_seconds, row.ended_at = status, active, at
    _set_clock(s, student_id, row.id, None)
    record_event(s, student_id, SessionEnded(
        type="session_ended", session_id=row.id, occurred_at=at,
        details={"outcome": status, "active_seconds": active}))


def _load(s: Session, student_id: uuid.UUID, session_id: uuid.UUID, now: datetime) -> tuple[StudySession, datetime | None]:
    """Lock and return a session and its running_since. A run that reached the plan is completed at that moment."""
    row = s.scalars(scoped(select(StudySession).where(StudySession.id == session_id).with_for_update(),
                           StudySession, student_id)).first()
    if row is None:
        raise ApiError(404, "session_not_found", "That session was not found.")
    running_since = s.scalar(select(t.session_clock.c.running_since).where(t.session_clock.c.session_id == session_id))
    if row.status == "active" and running_since is not None:
        cap = cap_seconds(row.planned_minutes)
        if row.active_seconds + max(0, int((now - running_since).total_seconds())) >= cap:
            _finish(s, student_id, row, "completed", cap, running_since + timedelta(seconds=cap - row.active_seconds))
            running_since = None
    return row, running_since


def start(s: Session, student_id: uuid.UUID, goal: str | None, planned_minutes: int, now: datetime) -> SessionView:
    for open_id in s.scalars(scoped(select(StudySession.id).where(StudySession.status.in_(OPEN)), StudySession, student_id)).all():
        row, running_since = _load(s, student_id, open_id, now)
        if row.status in OPEN:  # abandoned: mark it interrupted
            _finish(s, student_id, row, "interrupted", banked_seconds(
                row.active_seconds, running_since if row.status == "active" else None, now, cap_seconds(row.planned_minutes)), now)
    row = StudySession(student_id=student_id, goal=goal, planned_minutes=planned_minutes, status="active",
                       active_seconds=0, started_at=now)
    s.add(row)
    s.flush()
    _set_clock(s, student_id, row.id, now)
    record_event(s, student_id, SessionStarted(
        type="session_started", session_id=row.id, occurred_at=now, details={"planned_minutes": planned_minutes}))
    return _view(row, now, now)


def get(s: Session, student_id: uuid.UUID, session_id: uuid.UUID, now: datetime) -> SessionView:
    row, running_since = _load(s, student_id, session_id, now)
    return _view(row, running_since, now)


def current(s: Session, student_id: uuid.UUID, now: datetime) -> SessionView | None:
    open_id = s.scalars(scoped(select(StudySession.id).where(StudySession.status.in_(OPEN))
                               .order_by(StudySession.started_at.desc()), StudySession, student_id)).first()
    if open_id is None:
        return None
    view = get(s, student_id, open_id, now)
    return view if view.status in OPEN else None


def pause(s: Session, student_id: uuid.UUID, session_id: uuid.UUID, now: datetime) -> SessionView:
    row, running_since = _load(s, student_id, session_id, now)
    if row.status != "active":
        raise ApiError(409, "invalid_state", f"A {row.status} session cannot be paused.")
    row.active_seconds = banked_seconds(row.active_seconds, running_since, now, cap_seconds(row.planned_minutes))
    row.status = "paused"
    _set_clock(s, student_id, row.id, None)
    return _view(row, None, now)


def resume(s: Session, student_id: uuid.UUID, session_id: uuid.UUID, now: datetime) -> SessionView:
    row, _ = _load(s, student_id, session_id, now)
    if row.status != "paused":
        raise ApiError(409, "invalid_state", f"A {row.status} session cannot be resumed.")
    row.status = "active"
    _set_clock(s, student_id, row.id, now)
    return _view(row, now, now)


def end(s: Session, student_id: uuid.UUID, session_id: uuid.UUID, outcome: str, now: datetime) -> SessionView:
    """Finish a session. Ending an already ended session changes nothing (safe to retry)."""
    row, running_since = _load(s, student_id, session_id, now)
    if row.status in OPEN:
        active = banked_seconds(row.active_seconds, running_since if row.status == "active" else None, now,
                                cap_seconds(row.planned_minutes))
        _finish(s, student_id, row, outcome, active, now)
    return _view(row, None, now)
