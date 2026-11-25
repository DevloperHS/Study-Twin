"""Real Gemini calls through the whole route. At most 3 real calls in this file (free tier is about 20 a day).

The key comes from GEMINI_API_KEY in the environment or the repository-root .env. It is never printed or logged.
Skipped only when the key is truly absent. The real calls are counted from the ai_calls table, which logs each one.
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from sqlalchemy import text

from events_audit import DbAiCallSink
from llm import GeminiClient, LLMSettings, RetryPolicy
from tests.integration.explain.conftest import LESSON_TEXT, make_service

MAX_REAL_CALLS = 3


def _load_env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k.startswith("GEMINI_")}
    for parent in Path(__file__).resolve().parents:
        dotenv = parent / ".env"
        if dotenv.is_file():
            for line in dotenv.read_text(encoding="utf-8").splitlines():
                name, sep, value = line.partition("=")
                name = name.strip()
                if sep and name.startswith("GEMINI_") and name not in env:
                    env[name] = value.strip().strip('"').strip("'")
            break
    return env


ENV = _load_env()

pytestmark = [
    pytest.mark.gemini,
    pytest.mark.skipif(not ENV.get("GEMINI_API_KEY"), reason="GEMINI_API_KEY is not set"),
]


def test_real_explanation_then_cache_hit_then_another_mode(app_engine, owner_engine, make_client, new_student, content):
    settings = LLMSettings.from_env(ENV)
    settings = LLMSettings(**{**settings.__dict__, "timeout_seconds": 60.0, "retry": RetryPolicy(attempts=1)})
    client = GeminiClient(settings, sink=DbAiCallSink(app_engine))
    api = make_client(make_service(app_engine, client=client))
    student = new_student(api)
    start = LESSON_TEXT.index("nested")
    selection = {"start": start, "end": start + len("nested functions"), "kind": "line"}

    def real_calls() -> int:
        with owner_engine.connect() as c:
            return c.execute(text("SELECT count(*) FROM ai_calls WHERE purpose = 'explain'")).scalar_one()

    first = student.explain(content.text_block, selection)
    assert first.status_code == 200, first.text
    body = first.json()
    if body["fallback"] and body["reason"] == "limit":
        pytest.skip("free tier quota is used up today (HTTP 429 from Gemini)")
    assert body["fallback"] is False, f"real call failed, reason: {body['reason']}"
    assert body["label"] == "AI explanation" and body["from_cache"] is False
    assert len(body["text"]) > 20 and "@" not in body["text"]
    assert str(content.text_block) in body["source_block_ids"]
    assert real_calls() == 1

    again = student.explain(content.text_block, selection).json()  # identical: from the cache, no second call
    assert again["from_cache"] is True and again["text"] == body["text"]
    assert real_calls() == 1

    simpler = student.explain(content.text_block, selection, mode="simpler")
    assert simpler.status_code == 200
    sbody = simpler.json()
    if sbody["fallback"] and sbody["reason"] == "limit":
        pytest.skip("free tier quota is used up today (HTTP 429 from Gemini)")
    assert sbody["fallback"] is False and sbody["from_cache"] is False
    assert real_calls() == 2 <= MAX_REAL_CALLS
