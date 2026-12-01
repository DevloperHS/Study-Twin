"""Own my data (US-18): export everything, erase everything, and leave an audit entry for each.

Both walk every student-owned model in `db.models`, so a new student table is covered without
editing this file. Other components that keep student data outside Postgres (a search index, say)
register an erasure hook:

    register_erasure_hook(lambda session, student_id: index.drop(student_id))
"""

import json
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from fastapi.encoders import jsonable_encoder
from pgvector.sqlalchemy import Vector
from sqlalchemy import Engine, Table, delete, func, select, text
from sqlalchemy.dialects.postgresql import TSVECTOR
from sqlalchemy.orm import Session

import db.models  # noqa: F401  (registers every model)
from db.base import Base
from db.models import Student
from db.scope import scoped
from db.session import student_session

ErasureHook = Callable[[Session, uuid.UUID], None]
_hooks: list[ErasureHook] = []

DERIVED_TYPES = (Vector, TSVECTOR)  # rebuilt from the text, so not part of "everything you own"


def register_erasure_hook(fn: ErasureHook) -> ErasureHook:
    """`fn(session, student_id)` runs inside the erase transaction, before the rows go.
    If it raises, nothing is erased and the request fails."""
    _hooks.append(fn)
    return fn


def unregister_erasure_hook(fn: ErasureHook) -> None:
    _hooks.remove(fn)


def student_models() -> list[type]:
    """Every model whose rows belong to one student, in table-name order."""
    models = [m.class_ for m in Base.registry.mappers if m.class_ is Student or hasattr(m.class_, "student_id")]
    return sorted(models, key=lambda m: m.__tablename__)


def _audit(session: Session, action: str, rows: dict[str, int]) -> None:
    """Row counts only: no student id and no personal data."""
    session.execute(text("INSERT INTO audit.audit_log (action, details) VALUES (:a, CAST(:d AS jsonb))"),
                    {"a": action, "d": json.dumps({"rows": rows})})


def other_schema_tables() -> list[Table]:
    """Student tables kept outside the ORM models (own schemas), exported as "<schema>.<table>".
    Erasure already reaches them: their student_id references students(id) ON DELETE CASCADE."""
    from events_audit import tables as events_audit_tables  # imported here to avoid an import cycle

    return [t for t in events_audit_tables.metadata.sorted_tables if "student_id" in t.c]


def export_student(engine: Engine, student_id: uuid.UUID) -> dict[str, Any]:
    tables: dict[str, list[dict]] = {}
    with student_session(engine, student_id) as session:
        for model in student_models():
            columns = [c for c in model.__table__.columns if not isinstance(c.type, DERIVED_TYPES)]
            rows = session.execute(scoped(select(*columns), model, student_id)).mappings().all()
            tables[model.__tablename__] = [dict(r) for r in rows]
        for table in other_schema_tables():
            rows = session.execute(select(table).where(table.c.student_id == student_id)).mappings().all()
            tables[f"{table.schema}.{table.name}"] = [dict(r) for r in rows]
        _audit(session, "export", {name: len(rows) for name, rows in tables.items()})
    return {"exported_at": datetime.now(UTC), "tables": jsonable_encoder(tables)}


def delete_student_everywhere(engine: Engine, student_id: uuid.UUID) -> dict[str, int]:
    """Erase the student's rows from every table and run the erasure hooks. One transaction.
    Returns how many rows each table held. Safe to call again: a missing student has zero rows."""
    with student_session(engine, student_id) as session:
        for hook in _hooks:
            hook(session, student_id)
        counts = {m.__tablename__: session.scalar(scoped(select(func.count()).select_from(m), m, student_id))
                  for m in student_models()}
        session.execute(scoped(delete(Student), Student, student_id))  # the database cascades the rest
        _audit(session, "erase", counts)
    return counts
