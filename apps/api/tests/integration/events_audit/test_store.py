import uuid

import pytest
from sqlalchemy import delete, text, update
from sqlalchemy.exc import DBAPIError, ProgrammingError

from db.models import LearningEvent
from db.session import ensure_student, student_session
from events_audit import list_events, record_event, record_events
from events_audit.events import event_adapter


def new_student(app_engine) -> uuid.UUID:
    return ensure_student(app_engine, f"auth-{uuid.uuid4()}")


def ev(t="lesson_block_opened", **kw):
    return event_adapter.validate_python({"type": t, **kw})


def test_record_event_inserts_one_row_for_the_given_student(app_engine):
    sid = new_student(app_engine)
    with student_session(app_engine, sid) as s:
        eid = record_event(s, sid, ev("text_selected", details={"chars": 12}))
    with student_session(app_engine, sid) as s:
        rows = list_events(s, sid)
    assert [(r.id, r.type, r.details, r.student_id) for r in rows] == [(eid, "text_selected", {"chars": 12}, sid)]
    assert rows[0].occurred_at is not None


def test_record_events_keeps_order_and_explicit_time(app_engine):
    sid = new_student(app_engine)
    with student_session(app_engine, sid) as s:
        ids = record_events(s, sid, [ev(), ev("refresher_shown", occurred_at="2026-01-02T03:04:05+00:00")])
    assert len(ids) == 2 and ids[0] < ids[1]
    with student_session(app_engine, sid) as s:
        rows = {r.id: r for r in list_events(s, sid)}
    assert rows[ids[1]].occurred_at.isoformat() == "2026-01-02T03:04:05+00:00"


def test_student_id_must_be_a_real_uuid(app_engine):
    sid = new_student(app_engine)
    with student_session(app_engine, sid) as s, pytest.raises(TypeError):
        record_event(s, str(sid), ev())  # type: ignore[arg-type]


def test_events_cannot_be_updated_or_deleted_by_the_app_role(app_engine):
    sid = new_student(app_engine)
    with student_session(app_engine, sid) as s:
        eid = record_event(s, sid, ev())
    with pytest.raises(ProgrammingError), student_session(app_engine, sid) as s:
        s.execute(update(LearningEvent).where(LearningEvent.id == eid).values(type="text_selected"))
    with pytest.raises(ProgrammingError), student_session(app_engine, sid) as s:
        s.execute(delete(LearningEvent).where(LearningEvent.id == eid))


@pytest.mark.parametrize("stmt", [
    "UPDATE learning_events SET type='text_selected'", "DELETE FROM learning_events", "TRUNCATE learning_events",
])
def test_events_cannot_be_changed_even_by_the_owner(owner_engine, app_engine, stmt):
    sid = new_student(app_engine)
    with student_session(app_engine, sid) as s:
        record_event(s, sid, ev())
    with pytest.raises(DBAPIError), owner_engine.begin() as c:
        c.execute(text(stmt))


def test_one_student_cannot_read_or_write_another_students_events(app_engine):
    a, b = new_student(app_engine), new_student(app_engine)
    with student_session(app_engine, a) as s:
        record_event(s, a, ev())
    with student_session(app_engine, b) as s:
        assert list_events(s, b) == []
        assert list_events(s, a) == []  # row-level security hides them even if code forgot to scope
    with pytest.raises(DBAPIError), student_session(app_engine, b) as s:
        record_event(s, a, ev())  # writing as someone else is refused by the database


def test_list_events_pages_newest_first_and_filters_by_type(app_engine):
    sid = new_student(app_engine)
    with student_session(app_engine, sid) as s:
        ids = record_events(s, sid, [ev(), ev("text_selected"), ev(), ev("text_selected")])
    with student_session(app_engine, sid) as s:
        assert [r.id for r in list_events(s, sid, limit=2)] == [ids[3], ids[2]]
        assert [r.id for r in list_events(s, sid, before_id=ids[2])] == [ids[1], ids[0]]
        assert [r.id for r in list_events(s, sid, types=["text_selected"])] == [ids[3], ids[1]]
