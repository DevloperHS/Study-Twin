"""The only module that reads answer_keys. Server side only: never return these objects to a client
before the attempt is submitted."""

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from db.models import AnswerKey


@dataclass(frozen=True, slots=True)
class AnswerKeyView:
    question_id: uuid.UUID
    correct_option_ids: frozenset[str]
    option_beliefs: dict[str, str]  # wrong option id -> named wrong belief
    numeric_key: dict[str, Any] | None
    explanation: str | None


def get_answer_key(session: Session, question_id: uuid.UUID) -> AnswerKeyView | None:
    k = session.scalars(select(AnswerKey).where(AnswerKey.question_id == question_id)).first()
    if k is None:
        return None
    return AnswerKeyView(
        k.question_id, frozenset(k.correct_option_ids), dict(k.option_beliefs), k.numeric_key, k.explanation
    )
