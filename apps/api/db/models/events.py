"""Append-only history. A database trigger rejects UPDATE, DELETE and TRUNCATE (migration 0004)."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Identity, Index, Text, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from db import config as c
from db.base import Base
from db.models._common import NOW, one_of, student_fk

MAX_DETAILS_BYTES = 2048


class LearningEvent(Base):
    __tablename__ = "learning_events"
    __table_args__ = (
        ForeignKeyConstraint(
            ["student_id", "session_id"], ["study_sessions.student_id", "study_sessions.id"],
            name="fk_learning_events_session",
        ),
        CheckConstraint(one_of("type", c.EVENT_TYPES), name="type_valid"),
        CheckConstraint("jsonb_typeof(details) = 'object'", name="details_is_object"),
        CheckConstraint(f"octet_length(details::text) <= {MAX_DETAILS_BYTES}", name="details_small"),
        Index("ix_learning_events_student_id_occurred_at", "student_id", "occurred_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    student_id: Mapped[uuid.UUID] = student_fk()
    type: Mapped[str] = mapped_column(Text)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), **NOW)
    concept_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("concepts.id"))
    session_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
