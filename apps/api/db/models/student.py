"""Student-owned tables. Every one has row-level security (see migration 0006)."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from db import config as c
from db.base import Base
from db.models._common import NOW, UUID_PK, one_of, student_fk


class Student(Base):
    __tablename__ = "students"
    __table_args__ = (CheckConstraint(one_of("age_band", c.AGE_BANDS), name="age_band_valid"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    auth_user_id: Mapped[str] = mapped_column(Text, unique=True)  # Supabase user id
    age_band: Mapped[str | None] = mapped_column(Text)
    consent_version: Mapped[str | None] = mapped_column(Text)
    consented_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ai_consent: Mapped[bool] = mapped_column(Boolean, server_default="false")
    preferences: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    subjects: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'::text[]"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)
    last_active_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)


class StudySession(Base):
    __tablename__ = "study_sessions"
    __table_args__ = (
        UniqueConstraint("student_id", "id"),  # target of the composite foreign keys below
        CheckConstraint(one_of("status", c.SESSION_STATUSES), name="status_valid"),
        CheckConstraint("planned_minutes BETWEEN 1 AND 60", name="planned_minutes_range"),
        CheckConstraint("active_seconds >= 0", name="active_seconds_nonneg"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    student_id: Mapped[uuid.UUID] = student_fk()
    goal: Mapped[str | None] = mapped_column(Text)
    planned_minutes: Mapped[int] = mapped_column(SmallInteger, server_default="60")
    active_seconds: Mapped[int] = mapped_column(Integer, server_default="0")
    status: Mapped[str] = mapped_column(Text, server_default="active")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Attempt(Base):
    __tablename__ = "attempts"
    __table_args__ = (
        ForeignKeyConstraint(
            ["student_id", "session_id"], ["study_sessions.student_id", "study_sessions.id"], name="fk_attempts_session"
        ),
        CheckConstraint("score BETWEEN 0 AND 1", name="score_range"),
        CheckConstraint("response_ms >= 0", name="response_ms_nonneg"),
        CheckConstraint("hints_used >= 0", name="hints_nonneg"),
        CheckConstraint(one_of("confidence", c.CONFIDENCE_LEVELS), name="confidence_valid"),
        Index("ix_attempts_student_id_question_id", "student_id", "question_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    student_id: Mapped[uuid.UUID] = student_fk()
    question_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("questions.id"))
    question_version: Mapped[int] = mapped_column(Integer)
    session_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    response: Mapped[dict[str, Any]] = mapped_column(JSONB)
    is_correct: Mapped[bool] = mapped_column(Boolean)
    score: Mapped[float] = mapped_column(Float)  # 0 or 1 for MCQ, the MSQ score (0..1) otherwise
    response_ms: Mapped[int | None] = mapped_column(Integer)
    confidence: Mapped[str | None] = mapped_column(Text)
    hints_used: Mapped[int] = mapped_column(SmallInteger, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)


class MasteryState(Base):
    __tablename__ = "mastery_states"
    __table_args__ = (
        CheckConstraint("mastery BETWEEN 0 AND 1", name="mastery_range"),
        CheckConstraint(one_of("state", c.MASTERY_STATES), name="state_valid"),
        CheckConstraint("evidence_count >= 0", name="evidence_nonneg"),
        # PRD 2.4: Understood and Solid need mastery >= 0.8 and the misconception question passed.
        CheckConstraint(
            "state NOT IN ('understood', 'solid') OR (mastery >= 0.8 AND misconception_passed)",
            name="understood_rule",
        ),
        CheckConstraint("state <> 'not_seen' OR evidence_count = 0", name="not_seen_has_no_evidence"),
    )

    student_id: Mapped[uuid.UUID] = student_fk(primary_key=True)
    concept_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("concepts.id"), primary_key=True)
    mastery: Mapped[float] = mapped_column(Float, server_default="0")
    evidence_count: Mapped[int] = mapped_column(Integer, server_default="0")
    state: Mapped[str] = mapped_column(Text, server_default="not_seen")
    misconception_passed: Mapped[bool] = mapped_column(Boolean, server_default="false")
    last_practised_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)


class Misconception(Base):
    __tablename__ = "misconceptions"
    __table_args__ = (
        UniqueConstraint("student_id", "concept_id", "belief_key"),
        CheckConstraint(one_of("status", c.MISCONCEPTION_STATUSES), name="status_valid"),
        CheckConstraint("confidence BETWEEN 0 AND 1", name="confidence_range"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    student_id: Mapped[uuid.UUID] = student_fk()
    concept_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("concepts.id"))
    belief_key: Mapped[str] = mapped_column(Text)
    belief: Mapped[str] = mapped_column(Text)
    hypothesis: Mapped[str] = mapped_column(Text)
    evidence: Mapped[list[Any]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))  # attempt ids
    confidence: Mapped[float] = mapped_column(Float, server_default="0")
    status: Mapped[str] = mapped_column(Text, server_default="hypothesis")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)


class RevisionPlan(Base):
    __tablename__ = "revision_plans"
    __table_args__ = (
        CheckConstraint(one_of("status", c.REVISION_STATUSES), name="status_valid"),
        CheckConstraint("due_until >= due_from", name="window_ordered"),
        CheckConstraint("priority >= 0", name="priority_nonneg"),
        Index(
            "uq_revision_plans_one_pending", "student_id", "concept_id", unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        Index("ix_revision_plans_student_id_due_from", "student_id", "due_from"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    student_id: Mapped[uuid.UUID] = student_fk()
    concept_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("concepts.id"))
    due_from: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    due_until: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    priority: Mapped[float] = mapped_column(Float, server_default="0")
    reason: Mapped[str] = mapped_column(Text)  # shown by "Why this?"
    status: Mapped[str] = mapped_column(Text, server_default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)


class Report(Base):
    __tablename__ = "reports"
    __table_args__ = (
        CheckConstraint(one_of("target_type", c.REPORT_TARGETS), name="target_valid"),
        CheckConstraint(one_of("status", c.REPORT_STATUSES), name="status_valid"),
        CheckConstraint("char_length(message) BETWEEN 1 AND 2000", name="message_length"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    student_id: Mapped[uuid.UUID] = student_fk(index=True)
    target_type: Mapped[str] = mapped_column(Text)
    target_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, server_default="open")
    outcome: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AiCall(Base):
    """One model call. No student id, no prompt, no response: nothing personal (PRD 4.9)."""

    __tablename__ = "ai_calls"
    __table_args__ = (
        CheckConstraint("input_tokens >= 0 AND output_tokens >= 0", name="tokens_nonneg"),
        CheckConstraint("cost_usd >= 0", name="cost_nonneg"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, **NOW)
    model: Mapped[str] = mapped_column(Text)
    model_version: Mapped[str | None] = mapped_column(Text)
    purpose: Mapped[str] = mapped_column(Text)
    input_tokens: Mapped[int] = mapped_column(Integer, server_default="0")
    output_tokens: Mapped[int] = mapped_column(Integer, server_default="0")
    cost_usd: Mapped[float] = mapped_column(Numeric(12, 6), server_default="0")
    cache_hit: Mapped[bool] = mapped_column(Boolean, server_default="false")
    ok: Mapped[bool] = mapped_column(Boolean, server_default="true")
    latency_ms: Mapped[int | None] = mapped_column(Integer)
