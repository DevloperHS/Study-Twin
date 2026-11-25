"""Core tables of the `events_audit` schema (migration 0007).

A separate MetaData on purpose: these are not part of `db.base.Base`, so the db component's
table list and model parity checks stay exact.
"""

from sqlalchemy import BigInteger, Column, DateTime, Integer, MetaData, String, Table, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID

metadata = MetaData(schema="events_audit")

event_batches = Table(
    "event_batches", metadata,
    Column("student_id", UUID(as_uuid=True), primary_key=True),
    Column("idempotency_key", Text, primary_key=True),
    Column("event_count", Integer),
    Column("created_at", DateTime(timezone=True)),
)

session_clock = Table(
    "session_clock", metadata,
    Column("session_id", UUID(as_uuid=True), primary_key=True),
    Column("student_id", UUID(as_uuid=True)),
    Column("running_since", DateTime(timezone=True)),
)

audit_log = Table(
    "audit_log", metadata,
    Column("id", BigInteger, primary_key=True),
    Column("occurred_at", DateTime(timezone=True)),
    Column("actor_kind", String),
    Column("actor_ref", String),
    Column("action", String),
    Column("target_type", String),
    Column("target_id", String),
    Column("details", JSONB),
)

limit_counters = Table(
    "limit_counters", metadata,
    Column("key", Text, primary_key=True),
    Column("count", BigInteger),
    Column("expires_at", DateTime(timezone=True)),
)
