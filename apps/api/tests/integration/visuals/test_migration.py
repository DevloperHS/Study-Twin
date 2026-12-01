"""Migration 0010: a database deployed before widget_interacted existed accepts the new event type after upgrade."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.integration.db.conftest import admin_engine, make_database, migrate  # noqa: F401  (real-DB fixtures)

OLD_TYPES = ("lesson_block_opened", "text_selected", "explain_requested", "note_saved", "question_answered",
             "diagnostic_answered", "session_started", "session_ended", "report_filed", "refresher_shown",
             "diagnosis_challenged")


def _insert_event(engine, kind: str) -> None:
    with engine.begin() as conn:
        sid = conn.execute(text("INSERT INTO students (auth_user_id) VALUES (:a) RETURNING id"),
                           {"a": f"auth-{uuid.uuid4()}"}).scalar()
        conn.execute(text("INSERT INTO learning_events (student_id, type, details) VALUES (:s, :t, '{}'::jsonb)"),
                     {"s": sid, "t": kind})


def test_upgrade_adds_widget_interacted_to_an_older_database(make_database):  # noqa: F811
    engine = make_database()
    migrate(engine, "upgrade", "0009")
    old = ", ".join(repr(t) for t in OLD_TYPES)
    with engine.begin() as conn:  # put the database back to what was deployed before this feature
        conn.execute(text("ALTER TABLE learning_events DROP CONSTRAINT ck_learning_events_type_valid"))
        conn.execute(text(f"ALTER TABLE learning_events ADD CONSTRAINT ck_learning_events_type_valid "
                          f"CHECK (type IN ({old}))"))
    with pytest.raises(IntegrityError):
        _insert_event(engine, "widget_interacted")
    migrate(engine, "upgrade", "head")
    _insert_event(engine, "widget_interacted")
    with pytest.raises(IntegrityError):
        _insert_event(engine, "page_viewed")


def test_downgrade_removes_it_again(make_database):  # noqa: F811
    engine = make_database()
    migrate(engine, "upgrade", "head")
    migrate(engine, "downgrade", "0009")
    with pytest.raises(IntegrityError):
        _insert_event(engine, "widget_interacted")
