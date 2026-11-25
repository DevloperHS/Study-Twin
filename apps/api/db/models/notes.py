"""Saved notes with full-text search (tsvector + GIN) and vector search (pgvector + HNSW)."""

import uuid
from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import CheckConstraint, Computed, DateTime, ForeignKey, Index, Text
from sqlalchemy.dialects.postgresql import TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column

from db.base import Base
from db.config import EMBEDDING_DIM
from db.models._common import NOW, UUID_PK, student_fk

SEARCH_VECTOR_EXPR = "to_tsvector('english', selected_text || ' ' || note_text)"


class SavedNote(Base):
    __tablename__ = "saved_notes"
    __table_args__ = (
        CheckConstraint("char_length(selected_text || note_text) BETWEEN 1 AND 20000", name="has_text"),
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
