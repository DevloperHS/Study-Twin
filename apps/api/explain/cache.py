"""Explanation cache over the `explanation_cache` table (PRD 4.8). Generic lesson text only.

The table key is (block, block version, level, variant) and has no selection column. One row therefore holds
the JSON text `{selection key: {"text", "model"}}` with at most MAX_ENTRIES answers, oldest dropped first.
A hit needs the same selection, so the answer for one word is never served for another word.
Nothing about a student is stored: no student id, no anonymous id, no selected text.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import Engine, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert

from db.models import ExplanationCache
from db.session import system_session
from llm.cache import CachedExplanation

MAX_ENTRIES = 24

T = ExplanationCache


@dataclass(frozen=True)
class ExplainCacheKey:
    concept_id: uuid.UUID
    block_id: uuid.UUID
    block_version: int
    level: str
    variant: str  # the mode: default, simpler, steps, example
    selection: str  # "word:4:9" or "term:f0"


def _row_filter(key: ExplainCacheKey):
    return (T.block_id == key.block_id, T.block_version == key.block_version,
            T.level == key.level, T.variant == key.variant)


class DbExplanationCache:
    """Same get/put shape as `llm.ExplanationCache`, plus the block version and the selection."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def get(self, key: ExplainCacheKey) -> CachedExplanation | None:
        with system_session(self._engine) as s:
            row = s.execute(select(T.body, T.created_at).where(*_row_filter(key))).first()
            entry = json.loads(row.body).get(key.selection) if row else None
            if entry is None:
                return None
            s.execute(update(T).where(*_row_filter(key)).values(hits=T.hits + 1))
            return CachedExplanation(text=entry["text"], model=entry["model"], created_at=row.created_at)

    def put(self, key: ExplainCacheKey, text: str, model: str) -> CachedExplanation:
        with system_session(self._engine) as s:
            s.execute(
                pg_insert(T)
                .values(block_id=key.block_id, block_version=key.block_version, level=key.level,
                        variant=key.variant, concept_id=key.concept_id, body="{}", model=model)
                .on_conflict_do_nothing()
            )
            body = s.scalar(select(T.body).where(*_row_filter(key)).with_for_update())
            entries: dict = json.loads(body)
            entries.pop(key.selection, None)  # re-inserting moves it to the newest place
            entries[key.selection] = {"text": text, "model": model}
            while len(entries) > MAX_ENTRIES:
                del entries[next(iter(entries))]
            s.execute(update(T).where(*_row_filter(key)).values(body=json.dumps(entries), model=model))
        return CachedExplanation(text=text, model=model, created_at=datetime.now(UTC))
