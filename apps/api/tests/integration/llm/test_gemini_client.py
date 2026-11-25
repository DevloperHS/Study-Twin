"""GeminiClient against a real local HTTP server, through the real google-genai SDK."""

import pytest
from fake_gemini_server import TEST_KEY, Reply, api_error, embed_ok, gen_ok
from pydantic import BaseModel

from llm import (
    EMBED_DIM,
    LLMApiError,
    LLMBadResponse,
    LLMTimeout,
    ModelNotFound,
    ModelTier,
    PrivacyViolation,
    RateLimited,
)
from llm.config import RetryPolicy

ANON = "anon-0123456789"


class Card(BaseModel):
    title: str
    score: int


# ---- text ------------------------------------------------------------------------


async def test_text_roundtrip_sends_model_key_and_prompt(make_client, server, sink):
    server.script(gen_ok("Hello student", prompt_tokens=11, out_tokens=4, version="3.8-001"))
    client = make_client()
    r = await client.generate_text("Explain slope", purpose="explain", anon_id=ANON, system="Be brief")

    assert r.text == "Hello student"
    assert (r.usage.input_tokens, r.usage.output_tokens, r.usage.model_version) == (11, 4, "3.8-001")
    req = server.requests[0]
    assert "gemini-3.8-flash:generateContent" in req["path"]
    assert req["headers"].get("x-goog-api-key") == TEST_KEY
    assert req["body"]["contents"][0]["parts"][0]["text"] == "Explain slope"
    assert req["body"]["systemInstruction"]["parts"][0]["text"] == "Be brief"
    rec = sink.records[0]
    assert (rec.model, rec.purpose, rec.anon_id, rec.outcome, rec.cost) == (
        "gemini-3.8-flash",
        "explain",
        ANON,
        "ok",
        0.0,
    )
    assert (rec.input_tokens, rec.output_tokens, rec.model_version) == (11, 4, "3.8-001")


async def test_small_tier_uses_small_model(make_client, server):
    server.script(gen_ok("x"))
    await make_client().generate_text("hi", purpose="classify", anon_id=ANON, tier=ModelTier.SMALL)
    assert "gemini-3.5-flash-lite:generateContent" in server.requests[0]["path"]


async def test_empty_reply_is_bad_response_and_logged(make_client, server, sink):
    server.script(Reply(body={"candidates": [{"finishReason": "SAFETY"}]}))
    with pytest.raises(LLMBadResponse):
        await make_client().generate_text("hi", purpose="explain", anon_id=ANON)
    assert len(sink.records) == 1  # the call happened, so it is logged


# ---- json ------------------------------------------------------------------------


async def test_json_valid_reply_is_parsed_and_schema_is_requested(make_client, server):
    server.script(gen_ok('{"title": "Slope", "score": 3}'))
    r = await make_client().generate_json("rate it", Card, purpose="feedback", anon_id=ANON)
    assert r.data == Card(title="Slope", score=3)
    cfg = server.requests[0]["body"]["generationConfig"]
    assert cfg["responseMimeType"] == "application/json"
    assert "responseSchema" in cfg or "responseJsonSchema" in cfg


@pytest.mark.parametrize("bad", ["not json at all", '{"title": "x"}', '{"title": "x", "score": "high"}'])
async def test_json_invalid_reply_is_bad_response(make_client, server, bad):
    server.script(gen_ok(bad))
    with pytest.raises(LLMBadResponse):
        await make_client().generate_json("rate it", Card, purpose="feedback", anon_id=ANON)


# ---- embeddings ------------------------------------------------------------------


async def test_embed_requests_configured_dimension_and_normalizes(make_client, server):
    server.script(embed_ok([[3.0] + [4.0] + [0.0] * (EMBED_DIM - 2), [1.0] + [0.0] * (EMBED_DIM - 1)]))
    r = await make_client().embed(["a", "b"], purpose="embed_search", task_type="RETRIEVAL_DOCUMENT")

    req = server.requests[0]
    assert "gemini-embedding-2" in req["path"]
    assert "outputDimensionality" in str(req["body"]) and str(EMBED_DIM) in str(req["body"])
    assert len(r.vectors) == 2 and all(len(v) == EMBED_DIM for v in r.vectors)
    assert r.vectors[0][:2] == pytest.approx([0.6, 0.8])


async def test_embed_wrong_dimension_is_bad_response(make_client, server):
    server.script(embed_ok([[0.1] * 10]))
    with pytest.raises(LLMBadResponse):
        await make_client().embed(["a"], purpose="embed_search")


async def test_embed_wrong_count_is_bad_response(make_client, server):
    server.script(embed_ok([[0.1] * EMBED_DIM]))
    with pytest.raises(LLMBadResponse):
        await make_client().embed(["a", "b"], purpose="embed_search")


# ---- 429 and backoff -------------------------------------------------------------


async def test_429_is_retried_with_slow_exponential_backoff_then_succeeds(make_client, server, sleeps, sink):
    server.script(api_error(429), api_error(429), api_error(429), gen_ok("finally"))
    r = await make_client().generate_text("hi", purpose="explain", anon_id=ANON)
    assert r.text == "finally"
    assert sleeps == [5, 10, 20]
    assert len(server.requests) == 4
    assert [x.outcome for x in sink.records] == ["ok"]  # one record per logical call


async def test_persistent_429_raises_rate_limited_after_attempt_budget(make_client, server, sleeps, sink):
    server.script(*[api_error(429) for _ in range(4)])
    with pytest.raises(RateLimited) as e:
        await make_client().generate_text("hi", purpose="explain", anon_id=ANON)
    assert e.value.attempts == 4
    assert sleeps == [5, 10, 20]
    assert len(server.requests) == 4
    assert sink.records[0].outcome == "rate_limited"


async def test_retry_after_header_is_honoured_and_capped(make_client, server, sleeps):
    server.script(
        api_error(429, **{"Retry-After": "30"}), api_error(429, **{"Retry-After": "9999"}), gen_ok("ok")
    )
    await make_client().generate_text("hi", purpose="explain", anon_id=ANON)
    assert sleeps == [30, 60]


async def test_503_is_retried_too(make_client, server, sleeps):
    server.script(api_error(503), gen_ok("ok"))
    await make_client().generate_text("hi", purpose="explain", anon_id=ANON)
    assert sleeps == [5]


# ---- other errors ----------------------------------------------------------------


@pytest.mark.parametrize("status", [400, 401, 403, 500])
async def test_other_errors_are_typed_and_not_retried(make_client, server, sleeps, sink, status):
    server.script(api_error(status, "bad thing"))
    with pytest.raises(LLMApiError) as e:
        await make_client().generate_text("hi", purpose="explain", anon_id=ANON)
    assert e.value.status == status
    assert not isinstance(e.value, ModelNotFound)
    assert sleeps == [] and len(server.requests) == 1
    assert sink.records[0].outcome == "api_error"


async def test_timeout_is_typed(make_client, server, sink):
    server.script(Reply(body={}, delay=1.5))
    with pytest.raises(LLMTimeout):
        await make_client(timeout_seconds=0.3).generate_text("hi", purpose="explain", anon_id=ANON)
    assert sink.records[0].outcome == "timeout"


async def test_connection_refused_is_typed(make_client, server):
    client = make_client()
    server.stop()
    with pytest.raises(LLMApiError) as e:
        await client.generate_text("hi", purpose="explain", anon_id=ANON)
    assert e.value.status == 0


async def test_error_texts_never_contain_the_key(make_client, server):
    server.script(api_error(429), api_error(429), api_error(429), api_error(429))
    with pytest.raises(RateLimited) as e:
        await make_client().generate_text("hi", purpose="explain", anon_id=ANON)
    assert TEST_KEY not in str(e.value) and TEST_KEY not in repr(e.value)


# ---- model not found and fallback ------------------------------------------------


async def test_check_model_falls_back_when_not_found_and_remembers(make_client, server, sink):
    server.script(api_error(404, "model gemini-4-hydrogen not found"), gen_ok("checked"), gen_ok("again"))
    client = make_client()
    r = await client.generate_text("check this", purpose="blind_check", anon_id=ANON, tier=ModelTier.CHECK)
    assert r.text == "checked"
    assert "gemini-4-hydrogen" in server.requests[0]["path"]
    assert "gemini-3.6-flash" in server.requests[1]["path"]
    assert sink.records[0].model == "gemini-3.6-flash"

    await client.generate_text("again", purpose="blind_check", anon_id=ANON, tier=ModelTier.CHECK)
    assert "gemini-3.6-flash" in server.requests[2]["path"]  # no second try of the missing model


async def test_main_model_not_found_has_no_fallback(make_client, server):
    server.script(api_error(404))
    with pytest.raises(ModelNotFound):
        await make_client().generate_text("hi", purpose="explain", anon_id=ANON)
    assert len(server.requests) == 1


async def test_fallback_also_missing_raises(make_client, server):
    server.script(api_error(404), api_error(404))
    with pytest.raises(ModelNotFound):
        await make_client().generate_text("hi", purpose="blind_check", anon_id=ANON, tier=ModelTier.CHECK)


# ---- privacy before network ------------------------------------------------------


@pytest.mark.parametrize("bad", ["write to kid@example.com", "ring 98765 43210"])
async def test_personal_data_is_refused_before_any_request(make_client, server, sink, bad):
    client = make_client()
    with pytest.raises(PrivacyViolation):
        await client.generate_text(bad, purpose="explain", anon_id=ANON)
    with pytest.raises(PrivacyViolation):
        await client.generate_text("fine", purpose="explain", anon_id=ANON, system=bad)
    with pytest.raises(PrivacyViolation):
        await client.embed([bad], purpose="embed_search")
    with pytest.raises(PrivacyViolation):
        await client.generate_text("fine", purpose="explain", anon_id="asha@example.com")
    assert server.requests == [] and sink.records == []


def test_client_needs_a_key():
    from llm import GeminiClient, LLMSettings

    with pytest.raises(ValueError) as e:
        GeminiClient(LLMSettings(api_key=""))
    assert "GEMINI_API_KEY" in str(e.value)


def test_retry_policy_default_is_slow():
    p = RetryPolicy()
    assert p.base_delay >= 5 and p.attempts >= 3
