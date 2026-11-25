"""SQLAlchemy models for every table (PRD 4.7).

Conventions: uuid primary keys made by the database, `timestamptz` for every time, enums are
`text` plus a named CHECK. Student-owned tables carry `student_id` and are protected by row-level
security (see the migrations). Models define no relationship from Question to AnswerKey on
purpose: keys are read only through db.grading.
"""

import uuid
from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column

from db import config as c
from db.base import Base

UUID_PK = {"primary_key": True, "server_default": text("gen_random_uuid()")}
NOW = {"server_default": func.now()}


def one_of(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def status_checks() -> tuple[CheckConstraint, ...]:
    """Shared by every content table: valid status, and only a named person can approve."""
    return (
        CheckConstraint(one_of("status", c.CONTENT_STATUSES), name="status_valid"),
        CheckConstraint("status <> 'approved' OR approved_by IS NOT NULL", name="approved_has_reviewer"),
    )


class ContentColumns:
    """status, reviewer and timestamps shared by concepts, lesson_blocks and questions."""

    status: Mapped[str] = mapped_column(Text, server_default="draft")
    approved_by: Mapped[str | None] = mapped_column(Text)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)


# --- content (shared, not student data) -------------------------------------------------------


class Concept(ContentColumns, Base):
    __tablename__ = "concepts"
    __table_args__ = (
        *status_checks(),
        CheckConstraint("difficulty BETWEEN 1 AND 5", name="difficulty_range"),
        CheckConstraint("status <> 'approved' OR jsonb_array_length(sources) > 0", name="approved_has_sources"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    slug: Mapped[str] = mapped_column(Text, unique=True)
    subject: Mapped[str] = mapped_column(Text)
    chapter: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)
    difficulty: Mapped[int] = mapped_column(SmallInteger, server_default="3")
    sources: Mapped[list[Any]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))


class ConceptEdge(Base):
    """`concept_id` depends on `prerequisite_id`. Cycles are checked by the content importer."""

    __tablename__ = "concept_edges"
    __table_args__ = (CheckConstraint("concept_id <> prerequisite_id", name="no_self_loop"),)

    concept_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), primary_key=True)
    prerequisite_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), primary_key=True)


class LessonBlock(ContentColumns, Base):
    __tablename__ = "lesson_blocks"
    __table_args__ = (
        *status_checks(),
        UniqueConstraint("concept_id", "position"),
        CheckConstraint("version >= 1", name="version_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    concept_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(Text, server_default="text")
    body: Mapped[str] = mapped_column(Text)
    version: Mapped[int] = mapped_column(Integer, server_default="1")


class Question(ContentColumns, Base):
    """Question as the student sees it. Holds no answer, no wrong-belief links: see AnswerKey."""

    __tablename__ = "questions"
    __table_args__ = (
        *status_checks(),
        UniqueConstraint("concept_id", "purpose", "version"),
        CheckConstraint(one_of("purpose", c.QUESTION_PURPOSES), name="purpose_valid"),
        CheckConstraint(one_of("kind", c.QUESTION_KINDS), name="kind_valid"),
        CheckConstraint("(purpose = 'A') = (kind = 'mcq')", name="purpose_matches_kind"),
        CheckConstraint(
            "jsonb_array_length(options) = CASE kind WHEN 'mcq' THEN 4 ELSE 5 END", name="option_count"
        ),
        CheckConstraint("version >= 1", name="version_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    concept_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"), index=True)
    purpose: Mapped[str] = mapped_column(String(1))
    kind: Mapped[str] = mapped_column(Text)
    stem: Mapped[str] = mapped_column(Text)
    options: Mapped[list[Any]] = mapped_column(JSONB)  # [{"id": "a", "text": "..."}]
    version: Mapped[int] = mapped_column(Integer, server_default="1")


class AnswerKey(Base):
    """Kept apart from questions. Read only by db.grading, never joined into a question read."""

    __tablename__ = "answer_keys"
    __table_args__ = (
        CheckConstraint("jsonb_array_length(correct_option_ids) >= 1", name="has_correct_option"),
    )

    question_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), primary_key=True)
    correct_option_ids: Mapped[list[Any]] = mapped_column(JSONB)
    # {"b": "belief-key"}: which named wrong belief each wrong option points to.
    option_beliefs: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    # For calculation questions: {"value": 12.5, "unit": "m/s", "tolerance": 0.01}.
    numeric_key: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    explanation: Mapped[str | None] = mapped_column(Text)


class ExplanationCache(Base):
    """AI explanations cached by block, block version, level and variant (PRD 4.8).
    Generic lesson text only, never student data, so it is shared between students."""

    __tablename__ = "explanation_cache"
    __table_args__ = (
        CheckConstraint(one_of("level", c.EXPLAIN_LEVELS), name="level_valid"),
        CheckConstraint(one_of("variant", c.EXPLAIN_VARIANTS), name="variant_valid"),
    )

    block_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("lesson_blocks.id", ondelete="CASCADE"), primary_key=True)
    block_version: Mapped[int] = mapped_column(Integer, primary_key=True)
    level: Mapped[str] = mapped_column(Text, primary_key=True)
    variant: Mapped[str] = mapped_column(Text, primary_key=True, server_default="default")
    concept_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("concepts.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text)
    model: Mapped[str] = mapped_column(Text)
    hits: Mapped[int] = mapped_column(Integer, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)
