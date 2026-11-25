"""Database sink for llm's AI call log (PRD 2.11). One row per model call, no personal data.

`ai_calls` has no student column and no prompt or response column. The anonymous id in the record is
dropped on purpose. Free-text fields are checked against a strict pattern, so a caller bug cannot put
an email or a sentence of a lesson into the log.
"""

from __future__ import annotations

import logging
import re

from sqlalchemy import Engine, insert
from sqlalchemy.exc import SQLAlchemyError

from db.models import AiCall
from db.session import system_session
from llm.calls import AICallRecord

log = logging.getLogger(__name__)

_PURPOSE = re.compile(r"[a-z0-9_.:\-]{1,64}")
_MODEL = re.compile(r"[A-Za-z0-9_.:/\-]{1,100}")


def _clean(value: str | None, pattern: re.Pattern[str], fallback: str | None) -> str | None:
    return value if value is not None and pattern.fullmatch(value) else fallback


class DbAiCallSink:
    """Implements `llm.AICallSink`. A logging failure never breaks the student's request."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def record(self, call: AICallRecord) -> None:
        values = {
            "occurred_at": call.occurred_at,
            "model": _clean(call.model, _MODEL, "unknown"),
            "model_version": _clean(call.model_version, _MODEL, None),
            "purpose": _clean(call.purpose, _PURPOSE, "invalid_purpose"),
            "input_tokens": max(call.input_tokens, 0),
            "output_tokens": max(call.output_tokens, 0),
            "cost_usd": max(call.cost, 0.0),
            "ok": call.outcome == "ok",
        }
        try:
            with system_session(self._engine) as s:
                s.execute(insert(AiCall).values(**values))
        except SQLAlchemyError as exc:
            log.error("ai call log write failed: %s", type(exc).__name__)  # class only: no data in the log
