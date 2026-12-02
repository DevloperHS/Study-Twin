"""Migration 0013: a quiz run (more than 50 events) can be recorded as one idempotent batch."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.integration.db.conftest import admin_engine, make_database, migrate  # noqa: F401  (real-DB fixtures)


def _batch(engine, n: int) -> None:
    with engine.begin() as conn:
        sid = conn.execute(text("INSERT INTO students (auth_user_id) VALUES (:a) RETURNING id"),
                           {"a": f"auth-{uuid.uuid4()}"}).scalar()
        conn.execute(text("INSERT INTO events_audit.event_batches (student_id, idempotency_key, event_count) "
                          "VALUES (:s, :k, :n)"), {"s": sid, "k": f"key-{uuid.uuid4()}", "n": n})


def test_upgrade_allows_a_large_batch(make_database):  # noqa: F811
    engine = make_database()
    migrate(engine, "upgrade", "0012")
    with pytest.raises(IntegrityError):
        _batch(engine, 61)
    migrate(engine, "upgrade", "head")
    _batch(engine, 61)
    _batch(engine, 501)
    with pytest.raises(IntegrityError):
        _batch(engine, 1001)
    with pytest.raises(IntegrityError):
        _batch(engine, 0)


def test_downgrade_restores_the_old_limit(make_database):  # noqa: F811
    engine = make_database()
    migrate(engine, "upgrade", "head")
    migrate(engine, "downgrade", "0012")
    _batch(engine, 50)
    with pytest.raises(IntegrityError):
        _batch(engine, 51)
