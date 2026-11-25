import json

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError

from tests.integration.db.test_content_tables import new_concept
from tests.integration.db.test_student_tables import new_student

INSERT = ("INSERT INTO learning_events (student_id, type, concept_id, session_id, details) "
          "VALUES (:s, :t, :c, :sess, CAST(:d AS jsonb)) RETURNING id")


def add_event(conn, student, type="lesson_block_opened", concept=None, session=None, details=None) -> int:
    return conn.execute(text(INSERT), {"s": student, "t": type, "c": concept, "sess": session,
                                       "d": json.dumps(details or {})}).scalar()


@pytest.fixture
def student(migrated):
    with migrated.begin() as conn:
        return new_student(conn)


def test_append_and_read_back(migrated, student):
    with migrated.begin() as conn:
        concept = new_concept(conn)
        eid = add_event(conn, student, "question_answered", concept, details={"correct": True})
        row = conn.execute(text("SELECT type, occurred_at, details FROM learning_events WHERE id=:i"),
                           {"i": eid}).one()
    assert row.type == "question_answered" and row.details == {"correct": True} and row.occurred_at is not None


def test_every_documented_event_type_is_accepted_and_others_rejected(migrated, student):
    from db.config import EVENT_TYPES
    with migrated.begin() as conn:
        for t in EVENT_TYPES:
            add_event(conn, student, t)
    with pytest.raises(IntegrityError):
        with migrated.begin() as conn:
            add_event(conn, student, "page_viewed")


def test_details_must_be_a_small_object(migrated, student):
    with pytest.raises(IntegrityError):
        with migrated.begin() as conn:
            add_event(conn, student, details={"blob": "x" * 5000})
    with pytest.raises(IntegrityError):
        with migrated.begin() as conn:
            conn.execute(text(INSERT), {"s": student, "t": "text_selected", "c": None, "sess": None, "d": "[1]"})


def test_event_cannot_reference_another_students_session(migrated, student):
    with migrated.begin() as conn:
        other = new_student(conn)
        sid = conn.execute(text("INSERT INTO study_sessions (student_id) VALUES (:s) RETURNING id"),
                           {"s": other}).scalar()
    with pytest.raises(IntegrityError):
        with migrated.begin() as conn:
            add_event(conn, student, session=sid)


def test_update_is_rejected_even_for_the_owner_role(migrated, student):
    with migrated.begin() as conn:
        eid = add_event(conn, student)
    for sql in ("UPDATE learning_events SET type='session_ended' WHERE id=:i",
                "UPDATE learning_events SET details='{}' WHERE id=:i",
                "UPDATE learning_events SET student_id=student_id WHERE id=:i"):
        with pytest.raises(IntegrityError, match="append-only"):
            with migrated.begin() as conn:
                conn.execute(text(sql), {"i": eid})


def test_delete_and_truncate_are_rejected(migrated, student):
    with migrated.begin() as conn:
        eid = add_event(conn, student)
    with pytest.raises(IntegrityError, match="append-only"):
        with migrated.begin() as conn:
            conn.execute(text("DELETE FROM learning_events WHERE id=:i"), {"i": eid})
    with pytest.raises(IntegrityError, match="append-only"):
        with migrated.begin() as conn:
            conn.execute(text("DELETE FROM learning_events"))
    with pytest.raises(DBAPIError, match="append-only"):
        with migrated.begin() as conn:
            conn.execute(text("TRUNCATE learning_events"))
    with migrated.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM learning_events WHERE id=:i"), {"i": eid}).scalar() == 1


def test_erasing_a_student_on_request_removes_their_events(migrated):
    with migrated.begin() as conn:
        gone, kept = new_student(conn), new_student(conn)
        add_event(conn, gone)
        add_event(conn, gone, "session_started")
        add_event(conn, kept)
    with migrated.begin() as conn:
        conn.execute(text("DELETE FROM students WHERE id=:s"), {"s": gone})
    with migrated.connect() as conn:
        counts = dict(conn.execute(text(
            "SELECT student_id, count(*) FROM learning_events WHERE student_id IN (:a, :b) GROUP BY 1"),
            {"a": gone, "b": kept}).all())
    assert counts == {kept: 1}
