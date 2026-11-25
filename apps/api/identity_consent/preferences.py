"""Question settings (PRD 2.5). "Off" is temporary and the server decides when it ends.

Stored in `students.preferences`:
    {"question_frequency": "after_section",                      # the saved choice
     "off": {"until": "<iso time>", "session_id": "<uuid>|null"}}   # only while "off" is on

"Off" counts only while the clock is before `until` AND the study session it was set in has not
ended. `until` is capped at OFF_MAX, so a student who never starts a session still gets questions back.
The client sends only the wanted value, never a time or a session.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import Engine, select

from db.models import StudySession
from db.scope import scoped
from db.session import student_session
from identity_consent.profile import load_student
from identity_consent.schemas import PreferencesOut

FREQUENCIES = ("after_few_lines", "after_each_topic", "after_section")
DEFAULT_FREQUENCY = "after_each_topic"
OFF_MAX = timedelta(hours=4)
OPEN_SESSION = ("active", "paused")


def _saved(prefs: dict) -> str:
    value = prefs.get("question_frequency")
    return value if value in FREQUENCIES else DEFAULT_FREQUENCY


def _off_override(prefs: dict) -> tuple[datetime, str | None] | None:
    """(until, session id) of a well-formed override, else None."""
    off = prefs.get("off")
    if not isinstance(off, dict):
        return None
    try:
        until = datetime.fromisoformat(off["until"])
    except (KeyError, TypeError, ValueError):
        return None
    return (until if until.tzinfo else until.replace(tzinfo=UTC)), off.get("session_id")


def resolve(prefs: dict, now: datetime, session_status: str | None) -> tuple[str, datetime | None]:
    """(effective frequency, off-until). `session_status` is the status of the session "off" was set in."""
    override = _off_override(prefs)
    if override:
        until, session_id = override
        if now < until and (session_id is None or session_status in OPEN_SESSION):
            return "off", until
    return _saved(prefs), None


def _session_status(session, student_id: uuid.UUID, prefs: dict) -> str | None:
    override = _off_override(prefs)
    if not override or override[1] is None:
        return None
    try:
        session_id = uuid.UUID(str(override[1]))
    except ValueError:
        return None
    stmt = scoped(select(StudySession.status).where(StudySession.id == session_id), StudySession, student_id)
    return session.scalar(stmt)


def _read(session, student_id: uuid.UUID) -> PreferencesOut:
    prefs = load_student(session, student_id).preferences or {}
    effective, until = resolve(prefs, datetime.now(UTC), _session_status(session, student_id, prefs))
    return PreferencesOut(question_frequency=effective, saved_frequency=_saved(prefs), off_until=until)


def get_preferences(engine: Engine, student_id: uuid.UUID) -> PreferencesOut:
    with student_session(engine, student_id) as session:
        return _read(session, student_id)


def effective_question_frequency(engine: Engine, student_id: uuid.UUID) -> str:
    """What other components use: the frequency to apply right now, "off" included."""
    return get_preferences(engine, student_id).question_frequency


def set_question_frequency(engine: Engine, student_id: uuid.UUID, value: str) -> PreferencesOut:
    with student_session(engine, student_id) as session:
        student = load_student(session, student_id)
        prefs = {k: v for k, v in (student.preferences or {}).items() if k != "off"}
        if value == "off":
            open_session = session.scalar(scoped(
                select(StudySession.id).where(StudySession.status.in_(OPEN_SESSION))
                .order_by(StudySession.started_at.desc()).limit(1), StudySession, student_id))
            until = datetime.now(UTC) + OFF_MAX
            prefs["off"] = {"until": until.isoformat(), "session_id": str(open_session) if open_session else None}
        else:
            prefs["question_frequency"] = value
        student.preferences = prefs
        session.flush()
        return _read(session, student_id)
