"""The production embedder, built from the environment. Tests override `get_embedder`."""

from __future__ import annotations

import dataclasses
import os
from functools import lru_cache

from common.auth import get_engine
from events_audit import DbAiCallSink, DbCounterStore
from llm import LimitGate, Limits, LLMSettings, RetryPolicy
from search.embedding import Embedder


@lru_cache
def get_embedder() -> Embedder:
    """One attempt and a short timeout: a request never waits through long backoff (the note is
    saved either way and embedded later)."""
    engine = get_engine()
    settings = dataclasses.replace(
        LLMSettings.from_env(os.environ), retry=RetryPolicy(attempts=1), timeout_seconds=15
    )
    gate = LimitGate(DbCounterStore(engine), Limits.from_env(os.environ))
    return Embedder(settings, sink=DbAiCallSink(engine), gate=gate)
