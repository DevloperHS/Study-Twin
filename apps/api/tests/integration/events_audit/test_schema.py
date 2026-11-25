import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, ProgrammingError

from db.session import system_session

TABLES = {"event_batches", "session_clock", "audit_log", "limit_counters"}


def test_tables_live_in_their_own_schema(owner_engine):
    with owner_engine.connect() as c:
        found = set(c.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='events_audit'")).scalars())
        public = set(c.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='public'")).scalars())
    assert found == TABLES
    assert not TABLES & public


def test_student_tables_have_row_level_security(owner_engine):
    with owner_engine.connect() as c:
        rls = set(c.execute(text(
            "SELECT relname FROM pg_class WHERE relrowsecurity AND relnamespace='events_audit'::regnamespace")).scalars())
    assert {"event_batches", "session_clock"} <= rls


def test_audit_log_is_append_only_for_everyone(owner_engine):
    with owner_engine.begin() as c:
        c.execute(text("INSERT INTO events_audit.audit_log (actor_kind, actor_ref, action) VALUES ('system','job-1','x.y')"))
    for stmt in ("UPDATE events_audit.audit_log SET action='z'", "DELETE FROM events_audit.audit_log",
                 "TRUNCATE events_audit.audit_log"):
        with pytest.raises(DBAPIError), owner_engine.begin() as c:
            c.execute(text(stmt))


def test_app_role_can_insert_but_not_read_the_audit_log(app_engine):
    with system_session(app_engine) as s:
        s.execute(text("INSERT INTO events_audit.audit_log (actor_kind, actor_ref, action) VALUES ('system','job-2','x.y')"))
    with pytest.raises(ProgrammingError), system_session(app_engine) as s:
        s.execute(text("SELECT * FROM events_audit.audit_log"))
