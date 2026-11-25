import dataclasses

from llm.calls import AICallRecord, AICallSink, InMemoryAICallSink


def test_record_defaults_are_free_tier_and_hold_no_text():
    r = AICallRecord(model="gemini-3.8-flash", model_version="v1", purpose="explain", anon_id="anon-12345")
    assert r.cost == 0.0 and r.outcome == "ok"
    assert r.occurred_at.tzinfo is not None
    names = {f.name for f in dataclasses.fields(r)}
    assert not names & {"prompt", "response", "text", "email", "name"}


def test_in_memory_sink_collects_in_order():
    sink: AICallSink = InMemoryAICallSink()
    a = AICallRecord("m", None, "explain", None)
    b = AICallRecord("m", None, "embed_search", None, input_tokens=5)
    sink.record(a)
    sink.record(b)
    assert sink.records == [a, b]
