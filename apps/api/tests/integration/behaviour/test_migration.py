"""Migration 0011: a database deployed before notes_activity existed accepts the new event type after upgrade."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.integration.db.conftest import admin_engine, make_database, migrate  # noqa: F401  (real-DB fixtures)


def _insert_event(engine, kind: str) -> None:
    with engine.begin() as conn:
        sid = conn.execute(text("INSERT INTO students (auth_user_id) VALUES (:a) RETURNING id"),
                           {"a": f"auth-{uuid.uuid4()}"}).scalar()
        conn.execute(text("INSERT INTO learning_events (student_id, type, details) VALUES (:s, :t, '{}'::jsonb)"),
                     {"s": sid, "t": kind})


def test_upgrade_adds_notes_activity_to_an_older_database(make_database):  # noqa: F811
    engine = make_database()
    migrate(engine, "upgrade", "0010")
    with pytest.raises(IntegrityError):
        _insert_event(engine, "notes_activity")
    migrate(engine, "upgrade", "head")
    _insert_event(engine, "notes_activity")
    _insert_event(engine, "widget_interacted")  # the earlier type still works
    with pytest.raises(IntegrityError):
        _insert_event(engine, "tap_summary")


def test_downgrade_removes_it_again(make_database):  # noqa: F811
    engine = make_database()
    migrate(engine, "upgrade", "head")
    migrate(engine, "downgrade", "0010")
    with pytest.raises(IntegrityError):
        _insert_event(engine, "notes_activity")
    _insert_event(engine, "widget_interacted")
