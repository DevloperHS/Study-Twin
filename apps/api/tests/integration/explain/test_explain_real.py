"""The whole route against the REAL Gemini API. Three real calls for the whole explain suite, made once.

A module fixture makes the calls; many tests then assert on those real results. Repeats prove the cache because the
ai_calls table (one row per model call) does not grow. The key comes from GEMINI_API_KEY (environment or the
repository-root .env) and is never printed.

A test that needs an answer is skipped ONLY when the key is absent, or when the real call itself failed at the provider
(429 or 5xx after the client's own handling, shown by a failed row in ai_calls). Any other fallback fails the test.
"""

from __future__ import annotations

from dataclasses import dataclass

import pytest
from sqlalchemy import Engine, text

from llm import Limits
from tests.integration.explain.conftest import (
    LESSON_TEXT,
    Content,
    Student,
    gemini_env,
    make_service,
    real_gemini_client,
    unreachable_url,
)

pytestmark = [
    pytest.mark.gemini,
    pytest.mark.skipif(not gemini_env().get("GEMINI_API_KEY"), reason="GEMINI_API_KEY is not set"),
]

MAX_REAL_CALLS = 3
START = LESSON_TEXT.index("nested")
SEL = {"start": START, "end": START + len("nested functions"), "kind": "line"}


def _scalar(engine: Engine, sql: str, **p) -> int:
    with engine.connect() as c:
        return c.execute(text(sql), p).scalar_one()


@dataclass
class Run:
    a: Student
    b: Student
    c1: dict  # student A, explain, selection SEL            (real call 1)
    c2: dict  # student A, simpler, same selection           (real call 2)
    c3: dict  # student B, term f0 (the formula)             (real call 3)
    a_repeat: dict  # student A asks call 1 again: cache
    b_shared: dict  # student B asks call 1: shared cache
    capped: dict  # a student whose daily limit is 0 asks call 1: cache
    calls_after_real: int
    calls_after_repeats: int
    failed_calls: int


@pytest.fixture(scope="module")
def run(app_engine, owner_engine, make_client, content: Content) -> Run:
    real = make_client(make_service(app_engine, client=real_gemini_client(app_engine)))
    a, b = Student(real, app_engine), Student(real, app_engine)
    ai = "SELECT count(*) FROM ai_calls WHERE purpose = 'explain'"
    c1 = a.explain(content.text_block, SEL).json()
    if c1["fallback"]:  # the provider failed: do not spend more of a tiny quota
        c2 = c3 = c1
    else:
        c2 = a.explain(content.text_block, SEL, mode="simpler").json()
        c3 = b.explain(content.text_block, {"term_id": "f0"}).json()
    after_real = _scalar(owner_engine, ai)
    if c1["fallback"]:
        a_repeat = b_shared = c1
    else:
        a_repeat = a.explain(content.text_block, SEL).json()
        b_shared = b.explain(content.text_block, SEL).json()
    capped_api = make_client(make_service(app_engine, base_url=unreachable_url(),
                                          limits=Limits(explain_per_student_per_day=0)))
    capped = Student(capped_api, app_engine).explain(content.text_block, SEL).json()
    return Run(a, b, c1, c2, c3, a_repeat, b_shared, capped, after_real, _scalar(owner_engine, ai),
               _scalar(owner_engine, "SELECT count(*) FROM ai_calls WHERE ok = false"))


def answered(run: Run, result: dict) -> dict:
    """The real answer, or a skip when the provider itself failed, or a failure for any other fallback."""
    if result["fallback"]:
        if run.failed_calls:
            pytest.skip(f"the real Gemini call failed at the provider (fallback reason: {result['reason']})")
        pytest.fail(f"fell back without a provider failure: {result}")
    return result


def test_real_answer_is_labelled_and_shows_its_sources(run, content):
    r = answered(run, run.c1)
    assert r["label"] == "AI explanation" and r["from_cache"] is False and r["reason"] is None
    assert len(r["text"]) > 20 and "@" not in r["text"]
    assert r["source_block_ids"][0] == str(content.text_block)
    assert str(content.second_block) in r["source_block_ids"]
    assert str(content.draft_block) not in r["source_block_ids"] and str(content.pulled_block) not in r["source_block_ids"]
    assert r["has_numbers"] == any(ch.isdigit() for ch in r["text"])


def test_other_mode_and_term_selection_are_their_own_real_answers(run):
    c2, c3 = answered(run, run.c2), answered(run, run.c3)
    assert c2["from_cache"] is False and c3["from_cache"] is False
    assert c2["label"] == c3["label"] == "AI explanation" and c2["text"] and c3["text"]


def test_every_real_call_is_logged_and_within_the_budget(run, owner_engine):
    answered(run, run.c1)
    assert 1 <= run.calls_after_real <= MAX_REAL_CALLS
    with owner_engine.connect() as c:
        rows = c.execute(text("SELECT model, purpose, ok FROM ai_calls WHERE purpose = 'explain'")).all()
        columns = {r[0] for r in c.execute(text(
            "SELECT column_name FROM information_schema.columns WHERE table_name = 'ai_calls'"))}
    assert len(rows) == run.calls_after_real
    assert all(r.model for r in rows)
    assert not columns & {"student_id", "anon_id", "prompt", "response"}  # the log holds no student or text


def test_repeat_is_a_cache_hit_with_no_second_model_call(run):
    first = answered(run, run.c1)
    assert run.a_repeat["from_cache"] is True and run.a_repeat["fallback"] is False
    assert run.a_repeat["text"] == first["text"] and run.a_repeat["label"] == "AI explanation"
    assert run.calls_after_repeats == run.calls_after_real  # the log did not grow


def test_cache_is_shared_between_students(run):
    first = answered(run, run.c1)
    assert run.b_shared["from_cache"] is True and run.b_shared["text"] == first["text"]


def test_cache_hit_is_served_to_a_student_over_the_limit(run):
    answered(run, run.c1)
    assert run.capped["from_cache"] is True and run.capped["fallback"] is False


def test_answers_are_cached_per_selection_and_mode(run, owner_engine, content):
    answered(run, run.c1), answered(run, run.c2), answered(run, run.c3)
    with owner_engine.connect() as c:
        rows = c.execute(text("SELECT variant, body FROM explanation_cache WHERE block_id = :b"),
                         {"b": content.text_block}).all()
    variants = {r.variant for r in rows}
    assert {"default", "simpler"} <= variants
    bodies = " ".join(r.body for r in rows)
    assert f"line:{SEL['start']}:{SEL['end']}" in bodies and "term:f0" in bodies


def test_cache_holds_generic_text_only(run, owner_engine):
    answered(run, run.c1)
    with owner_engine.connect() as c:
        stored = " ".join(r[0] for r in c.execute(text("SELECT body || model FROM explanation_cache")))
    service = run.a.client.service
    for student in (run.a, run.b):
        for private in (str(student.id), student.id.hex, student.auth_user_id, service.anon_id(student.id)):
            assert private not in stored
    assert "@" not in stored


def test_events_are_ids_only_and_isolated_per_student(run, owner_engine, content):
    answered(run, run.c1)

    def rows(student):
        with owner_engine.connect() as c:
            return c.execute(text("SELECT type, details, concept_id FROM learning_events WHERE student_id=:s ORDER BY id"),
                             {"s": student.id}).all()

    a_events, b_events = rows(run.a), rows(run.b)
    assert [e.type for e in a_events] == ["text_selected", "explain_requested"] * 3  # c1, c2, repeat
    assert [e.type for e in b_events] == ["text_selected", "explain_requested"] * 2  # c3, shared
    assert all(e.concept_id == content.concept_id for e in a_events + b_events)
    flat = str([e.details for e in a_events + b_events])
    assert "nested functions" not in flat and "frac" not in flat  # no selected text
    assert a_events[1].details == {"block_id": content.text_block.hex, "mode": "explain", "level": "standard"}
    assert a_events[3].details["mode"] == "simpler"
    assert a_events[0].details["start"] == SEL["start"]


def test_the_ai_wrote_no_score_or_state(run, owner_engine):
    answered(run, run.c1)
    for table in ("attempts", "mastery_states", "misconceptions", "revision_plans"):
        for student in (run.a, run.b):
            assert _scalar(owner_engine, f"SELECT count(*) FROM {table} WHERE student_id = :s", s=student.id) == 0


def test_no_personal_data_in_any_answer(run):
    for r in (run.c1, run.c2, run.c3):
        if not r["fallback"]:
            assert "@" not in r["text"]
            for private in (str(run.a.id), run.a.auth_user_id, str(run.b.id), run.b.auth_user_id):
                assert private not in r["text"]
