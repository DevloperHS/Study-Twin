from datetime import UTC, datetime

from sqlalchemy import create_engine, text

from events_audit import DbAiCallSink
from llm.calls import AICallRecord

ANON = "anon-7f3a9c1d2b4e"


def rows(owner_engine, purpose):
    with owner_engine.connect() as c:
        return c.execute(text("SELECT * FROM ai_calls WHERE purpose = :p ORDER BY id"), {"p": purpose}).mappings().all()


def test_a_call_is_written_with_model_version_purpose_and_tokens(owner_engine, app_engine):
    when = datetime(2026, 3, 4, 5, 6, 7, tzinfo=UTC)
    DbAiCallSink(app_engine).record(AICallRecord(
        model="gemini-3.8-flash", model_version="3.8-flash-001", purpose="explain_t1", anon_id=ANON,
        input_tokens=120, output_tokens=45, outcome="ok", cost=0.0, occurred_at=when))
    (row,) = rows(owner_engine, "explain_t1")
    assert (row["model"], row["model_version"], row["input_tokens"], row["output_tokens"]) == (
        "gemini-3.8-flash", "3.8-flash-001", 120, 45)
    assert row["ok"] is True and row["occurred_at"] == when and float(row["cost_usd"]) == 0.0


def test_failed_calls_are_logged_with_ok_false(owner_engine, app_engine):
    sink = DbAiCallSink(app_engine)
    for outcome in ("rate_limited", "timeout", "api_error", "bad_response"):
        sink.record(AICallRecord(model="m", model_version=None, purpose="explain_t2", anon_id=ANON, outcome=outcome))
    got = rows(owner_engine, "explain_t2")
    assert len(got) == 4 and not any(r["ok"] for r in got)


def test_no_prompt_text_and_no_anonymous_id_reach_the_table(owner_engine, app_engine):
    DbAiCallSink(app_engine).record(AICallRecord(model="m", model_version="v", purpose="explain_t3", anon_id=ANON))
    (row,) = rows(owner_engine, "explain_t3")
    assert ANON not in " ".join(str(v) for v in row.values())
    with owner_engine.connect() as c:
        columns = set(c.execute(text(
            "SELECT column_name FROM information_schema.columns WHERE table_name='ai_calls'")).scalars())
    assert not columns & {"prompt", "response", "text", "anon_id", "student_id", "email"}


def test_a_purpose_that_holds_personal_data_is_not_stored(owner_engine, app_engine):
    DbAiCallSink(app_engine).record(AICallRecord(model="m", model_version=None, purpose="kid@example.com", anon_id=None))
    with owner_engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM ai_calls WHERE purpose LIKE '%@%'")).scalar() == 0
        assert c.execute(text("SELECT count(*) FROM ai_calls WHERE purpose = 'invalid_purpose'")).scalar() >= 1


def test_a_database_failure_does_not_break_the_students_request(app_engine):
    dead = create_engine(app_engine.url.set(port=1), connect_args={"connect_timeout": 2})  # nothing listens here
    DbAiCallSink(dead).record(AICallRecord(model="m", model_version=None, purpose="explain_t5", anon_id=None))
