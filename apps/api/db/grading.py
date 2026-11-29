"""The only module that reads answer keys. Server side only: never return these objects to a client
before the attempt is submitted. The app role has no grant on answer_keys: it reads one key of an
approved question at a time through the SECURITY DEFINER function answer_key_for() (migration 0009)."""

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session


@dataclass(frozen=True, slots=True)
class AnswerKeyView:
    question_id: uuid.UUID
    correct_option_ids: frozenset[str]
    option_beliefs: dict[str, str]  # wrong option id -> named wrong belief
    numeric_key: dict[str, Any] | None
    explanation: str | None


def get_answer_key(session: Session, question_id: uuid.UUID) -> AnswerKeyView | None:
    k = session.execute(text("SELECT * FROM answer_key_for(:q)"), {"q": question_id}).mappings().first()
    if k is None:
        return None
    return AnswerKeyView(
        k["question_id"], frozenset(k["correct_option_ids"]), dict(k["option_beliefs"]), k["numeric_key"], k["explanation"]
    )
