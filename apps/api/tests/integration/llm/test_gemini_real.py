"""Smoke tests against the REAL Gemini API. Run only when GEMINI_API_KEY is set.

Free tier limits are tiny (PRD 4.11), so each test makes one call and 429 is a skip, not a failure.
"""

import dataclasses
import os

import pytest
from pydantic import BaseModel

from llm import (
    EMBED_DIM,
    GeminiClient,
    InMemoryAICallSink,
    LLMSettings,
    ModelTier,
    RateLimited,
    RetryPolicy,
)

pytestmark = [
    pytest.mark.gemini,
    pytest.mark.skipif(not os.environ.get("GEMINI_API_KEY"), reason="GEMINI_API_KEY is not set"),
]

ANON = "anon-real-0001"


class Answer(BaseModel):
    word: str


@pytest.fixture
def real():
    sink = InMemoryAICallSink()
    settings = LLMSettings.from_env(os.environ)
    settings = dataclasses.replace(settings, retry=RetryPolicy(attempts=2, base_delay=10))
    return GeminiClient(settings, sink=sink), sink


async def test_real_text(real):
    client, sink = real
    try:
        r = await client.generate_text("Reply with the single word: pong", purpose="smoke", anon_id=ANON)
    except RateLimited:
        pytest.skip("free tier rate limit")
    assert r.text.strip()
    assert sink.records[0].outcome == "ok" and sink.records[0].input_tokens > 0


async def test_real_json(real):
    client, _ = real
    try:
        r = await client.generate_json(
            'Give one common English word in the field "word".',
            Answer,
            purpose="smoke",
            anon_id=ANON,
            tier=ModelTier.SMALL,
        )
    except RateLimited:
        pytest.skip("free tier rate limit")
    assert r.data.word


async def test_real_embedding_has_configured_dimension(real):
    client, _ = real
    try:
        r = await client.embed(["chain rule", "derivative of a composite function"], purpose="smoke")
    except RateLimited:
        pytest.skip("free tier rate limit")
    assert len(r.vectors) == 2 and all(len(v) == EMBED_DIM for v in r.vectors)


async def test_real_check_model_resolves_or_falls_back(real):
    client, sink = real
    try:
        await client.generate_text("Reply with: ok", purpose="smoke", anon_id=ANON, tier=ModelTier.CHECK)
    except RateLimited:
        pytest.skip("free tier rate limit")
    assert sink.records[0].model in {"gemini-4-hydrogen", "gemini-3.6-flash"}
