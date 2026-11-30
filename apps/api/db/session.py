"""Engines and sessions. This is how the API talks to the database.

    engine = create_app_engine()                       # connects as the non-superuser app role
    with student_session(engine, student_id) as s:     # RLS now shows only this student's rows
        s.scalars(scoped(select(SavedNote), SavedNote, student_id))   # and code scopes it too

Both locks stay on: `scoped()` in code, row-level security in Postgres.
"""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import Engine, create_engine, func, select, text
from sqlalchemy.engine import URL
from sqlalchemy.orm import Session

from db import config


def create_app_engine(url: str | URL | None = None, **kw) -> Engine:
    """Engine for the API: the app role, so row-level security applies.

    The database may be far from the API (Supabase pooler). A fresh connection can take seconds, so connections are
    kept alive with TCP keepalives and recycled before the pooler drops them, and a hung connect gives up after 10 s.
    """
    opts = {
        "pool_pre_ping": True,
        "pool_recycle": 240,
        "connect_args": {"connect_timeout": 10, "keepalives": 1, "keepalives_idle": 30, "keepalives_interval": 10, "keepalives_count": 3},
    }
    return create_engine(url or config.app_url(), **{**opts, **kw})


def create_owner_engine(url: str | URL | None = None, **kw) -> Engine:
    """Engine for the content importer, retention jobs and staff tools. Bypasses RLS: never use in a request."""
    return create_engine(url or config.owner_url(), **kw)


def as_uuid(value: uuid.UUID | str) -> uuid.UUID:
    """Reject anything that is not a real UUID before it reaches the database."""
    return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))


@contextmanager
def student_session(engine: Engine, student_id: uuid.UUID | str) -> Iterator[Session]:
    """One transaction acting as `student_id`. Commits on success, rolls back on error.

    The id is set with set_config(..., is_local=true), i.e. SET LOCAL: it lasts for this
    transaction only, so a pooled connection never carries it to the next request.
    """
    sid = as_uuid(student_id)
    with Session(engine) as session, session.begin():
        session.execute(select(func.set_config(config.STUDENT_SETTING, str(sid), True)))
        yield session


@contextmanager
def system_session(engine: Engine) -> Iterator[Session]:
    """One transaction with no signed-in student: content, AI call log, sign-in lookup.
    Student-owned tables look empty here."""
    with Session(engine) as session, session.begin():
        yield session


def resolve_student_id(engine: Engine, auth_user_id: str) -> uuid.UUID | None:
    """Map a Supabase user id to our student id. Returns only that id, through a SECURITY DEFINER function."""
    with system_session(engine) as session:
        return session.execute(text("SELECT app_resolve_student(:a)"), {"a": auth_user_id}).scalar()


def ensure_student(engine: Engine, auth_user_id: str) -> uuid.UUID:
    """Find the student for a Supabase user, creating the row on first sign-in."""
    existing = resolve_student_id(engine, auth_user_id)
    if existing:
        return existing
    new_id = uuid.uuid4()
    with student_session(engine, new_id) as session:
        session.execute(
            text("INSERT INTO students (id, auth_user_id) VALUES (:i, :a) ON CONFLICT (auth_user_id) DO NOTHING"),
            {"i": new_id, "a": auth_user_id},
        )
    found = resolve_student_id(engine, auth_user_id)  # may be the other request's row if two raced
    assert found is not None
    return found
