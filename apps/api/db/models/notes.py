"""Saved notes with full-text search (tsvector + GIN) and vector search (pgvector + HNSW)."""

import uuid
from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import Boolean, CheckConstraint, Computed, DateTime, ForeignKey, ForeignKeyConstraint, Index, Text, text
from sqlalchemy.dialects.postgresql import TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column

from db.base import Base
from db import config as c
from db.config import EMBEDDING_DIM
from db.models._common import NOW, UUID_PK, one_of, student_fk

SEARCH_VECTOR_EXPR = "to_tsvector('english', selected_text || ' ' || note_text)"


class SavedNote(Base):
    __tablename__ = "saved_notes"
    __table_args__ = (
        CheckConstraint("char_length(selected_text || note_text) BETWEEN 1 AND 20000", name="has_text"),
        CheckConstraint(one_of("kind", c.NOTE_KINDS), name="kind_valid"),
        CheckConstraint(one_of("source", c.NOTE_SOURCES), name="source_valid"),
        CheckConstraint(one_of("status", c.NOTE_STATUSES), name="status_valid"),
        CheckConstraint("(status IS NOT NULL) = (kind IN ('doubt', 'question'))", name="status_for_doubt_question"),
        ForeignKeyConstraint(
            ["student_id", "session_id"], ["study_sessions.student_id", "study_sessions.id"],
            name="fk_saved_notes_session", ondelete="SET NULL (session_id)",
        ),
        Index(
            "uq_saved_notes_one_question_note", "student_id", "question_id", unique=True,
            postgresql_where=text("kind = 'question' AND question_id IS NOT NULL"),
        ),
        Index("ix_saved_notes_student_id_session_id", "student_id", "session_id"),
        CheckConstraint(
            "quiz_key IS NULL OR (kind = 'question' AND char_length(quiz_key) BETWEEN 3 AND 200)",
            name="quiz_key_only_for_question",
        ),
        Index(
            "uq_saved_notes_one_quiz_question_note", "student_id", "quiz_key", unique=True,
            postgresql_where=text("kind = 'question' AND quiz_key IS NOT NULL"),
        ),
        Index("ix_saved_notes_search_vector", "search_vector", postgresql_using="gin"),
        Index(
            "ix_saved_notes_embedding", "embedding", postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
        Index("ix_saved_notes_student_id_created_at", "student_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), **UUID_PK)
    student_id: Mapped[uuid.UUID] = student_fk()
    source_block_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("lesson_blocks.id", ondelete="SET NULL"))
    concept_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("concepts.id", ondelete="SET NULL"))
    selected_text: Mapped[str] = mapped_column(Text, server_default="")
    note_text: Mapped[str] = mapped_column(Text, server_default="")
    search_vector: Mapped[Any] = mapped_column(TSVECTOR, Computed(SEARCH_VECTOR_EXPR, persisted=True))
    embedding: Mapped[Any | None] = mapped_column(Vector(EMBEDDING_DIM))  # filled by the embedding job
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)
    kind: Mapped[str] = mapped_column(Text, server_default="explanation")
    source: Mapped[str] = mapped_column(Text, server_default="manual")
    status: Mapped[str | None] = mapped_column(Text)  # open or resolved; only for doubt and question notes
    ai_generated: Mapped[bool] = mapped_column(Boolean, server_default="false")  # keeps the "AI explanation" label
    question_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("questions.id", ondelete="SET NULL"))
    session_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    quiz_key: Mapped[str | None] = mapped_column(Text)  # "<chapter>/<question id>" of a struggled chapter-quiz question
