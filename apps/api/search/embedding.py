"""Turns text into vectors for search, and never gets in the way.

`Embedder.embed` returns one entry per text: a vector, or None when the text was not embedded.
It raises nothing: a limit, an outage, a rate limit or private text all give None, so saving a note
and searching keep working on keywords. Emails and phone numbers are never sent to the provider.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Sequence

from starlette.concurrency import run_in_threadpool

from llm import (
    AICallSink,
    GeminiClient,
    LimitGate,
    LLMError,
    LLMSettings,
    contains_personal_data,
)

log = logging.getLogger(__name__)

Vector = list[float]


class Embedder:
    """A fresh `GeminiClient` per call: it holds no connection, so it is safe across event loops."""

    def __init__(self, settings: LLMSettings, *, sink: AICallSink | None = None, gate: LimitGate | None = None):
        self._settings = settings
        self._sink = sink
        self._gate = gate

    async def embed(self, texts: Sequence[str], student_id: uuid.UUID, *, purpose: str = "search") -> list[Vector | None]:
        out: list[Vector | None] = [None] * len(texts)
        sendable = [i for i, t in enumerate(texts) if t.strip() and not contains_personal_data(t)]
        if not sendable or not self._settings.api_key:
            return out
        anon_id = str(student_id)
        client = GeminiClient(self._settings, sink=self._sink)
        try:
            if self._gate is not None:
                await run_in_threadpool(self._gate.acquire, anon_id, "other")
            result = await client.embed([texts[i] for i in sendable], purpose=purpose, anon_id=anon_id)
        except LLMError as exc:
            log.info("embedding skipped: %s", type(exc).__name__)  # the class only: never text or key
            return out
        finally:
            await client.aclose()
        for i, vector in zip(sendable, result.vectors, strict=True):
            out[i] = vector
        return out
