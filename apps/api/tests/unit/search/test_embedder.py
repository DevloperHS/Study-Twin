"""Embedder with the real GeminiClient. The failure path is a real connection to a port nobody listens on."""

import uuid

from llm import InMemoryAICallSink, LimitGate, Limits, LLMSettings, RetryPolicy
from search.embedding import Embedder

UNREACHABLE = LLMSettings(
    api_key="not-a-real-key", base_url="http://127.0.0.1:1", timeout_seconds=1, retry=RetryPolicy(attempts=1)
)
STUDENT = uuid.UUID("6f1c2d3e-0000-4000-8000-000000000001")


def make(gate=None):
    sink = InMemoryAICallSink()
    return Embedder(UNREACHABLE, sink=sink, gate=gate or LimitGate()), sink


async def test_failure_gives_none_not_an_exception():
    embedder, sink = make()
    assert await embedder.embed(["slope of a curve"], STUDENT) == [None]
    assert len(sink.records) == 1 and sink.records[0].outcome != "ok"


async def test_text_with_personal_data_is_never_sent():
    embedder, sink = make()
    out = await embedder.embed(["email me at pat@example.com", "call 98765 43210 tonight"], STUDENT)
    assert out == [None, None]
    assert sink.records == []  # not even a failed call: nothing left the process


async def test_only_the_clean_texts_in_a_mixed_batch_are_sent():
    embedder, sink = make()
    out = await embedder.embed(["write to pat@example.com", "speed is distance over time"], STUDENT)
    assert out == [None, None]  # the clean one failed on the dead port
    assert len(sink.records) == 1  # one batch call, holding only the clean text


async def test_limit_reached_means_no_call():
    embedder, sink = make(LimitGate(limits=Limits(requests_per_minute=0)))
    assert await embedder.embed(["anything"], STUDENT) == [None]
    assert sink.records == []


async def test_empty_input_does_nothing():
    embedder, sink = make()
    assert await embedder.embed([], STUDENT) == []
    assert sink.records == []


async def test_a_missing_key_means_keyword_search_only():
    sink = InMemoryAICallSink()
    embedder = Embedder(LLMSettings(api_key=""), sink=sink)
    assert await embedder.embed(["anything"], STUDENT) == [None]
    assert sink.records == []
