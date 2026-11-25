"""Core tables of the `assessment` schema (migration 0009).

A separate MetaData on purpose: these are not part of `db.base.Base`, so the db component's
table list and model parity checks stay exact.
"""

from sqlalchemy import Boolean, Column, DateTime, Integer, MetaData, Table, Text, text
from sqlalchemy.dialects.postgresql import JSONB, UUID

metadata = MetaData(schema="assessment")

runs = Table(
    "runs", metadata,
    Column("id", UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")),
    Column("student_id", UUID(as_uuid=True)),
    Column("kind", Text),
    Column("chapter_id", Text),
    Column("concept_ids", JSONB),
    Column("status", Text),
    Column("summary", JSONB),
    Column("started_at", DateTime(timezone=True)),
    Column("finished_at", DateTime(timezone=True)),
)

run_items = Table(
    "run_items", metadata,
    Column("run_id", UUID(as_uuid=True), primary_key=True),
    Column("position", Integer, primary_key=True),
    Column("student_id", UUID(as_uuid=True)),
    Column("concept_id", UUID(as_uuid=True)),
    Column("question_id", UUID(as_uuid=True)),
    Column("purpose", Text),
    Column("attempt_id", UUID(as_uuid=True)),
    Column("status", Text),
    Column("selected", JSONB),
    Column("confidence", Text),
    Column("passed", Boolean),
    Column("band", Text),
    Column("note", Text),
    Column("answered_at", DateTime(timezone=True)),
)
