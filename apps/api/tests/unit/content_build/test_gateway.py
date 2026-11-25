"""The gateway is tested with a scripted stand-in for the model provider (the one external thing).
Everything else (cache files, pacing, quota stop) is the real code on real temp files."""

import pytest
from content_build.drafts import OverviewDraft
from content_build.gateway import Gateway, QuotaExhausted
from content_build.store import ResponseCache

from llm import JsonResult, ModelTier, RateLimited
from llm.client import Usage
from llm.errors import LLMApiError, LLMBadResponse

REPLY = OverviewDraft(covers="c", why_it_matters="w", leads_to="l")


class Provider:
    """Plays a script of outcomes: a model object is returned, an exception is raised."""

    def __init__(self, script):
        self.script = list(script)
        self.calls = []

    async def generate_json(self, prompt, schema, *, purpose, anon_id, tier=ModelTier.MAIN, system=None):
        self.calls.append((tier, prompt))
        step = self.script.pop(0)
        if isinstance(step, Exception):
            raise step
        return JsonResult(data=step, usage=Usage(model=f"model-{tier.value}"))


class Clock:
    def __init__(self):
        self.now = 1000.0
        self.slept = []

    def time(self):
        return self.now

    async def sleep(self, seconds):
        self.slept.append(seconds)
        self.now += seconds


def make(provider, tmp_path, clock=None):
    clock = clock or Clock()
    gw = Gateway(provider, ResponseCache(tmp_path / "c"), model_for=lambda t: f"model-{t.value}",
                 clock=clock.time, sleep=clock.sleep, min_interval=13.0, minute_wait=65.0)
    return gw, clock


async def test_second_identical_request_is_served_from_disk_without_a_call(tmp_path):
    provider = Provider([REPLY])
    gw, _ = make(provider, tmp_path)
    first = await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t")
    second = await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t")
    assert first == second == REPLY and len(provider.calls) == 1
    assert gw.calls == {"main": 1} and gw.cache_hits == 1


async def test_cache_survives_a_new_gateway_on_the_same_folder(tmp_path):
    gw, _ = make(Provider([REPLY]), tmp_path)
    await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t")
    provider2 = Provider([])
    gw2, _ = make(provider2, tmp_path)
    assert await gw2.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t") == REPLY
    assert provider2.calls == []


async def test_calls_to_one_model_are_spaced_apart(tmp_path):
    gw, clock = make(Provider([REPLY, REPLY, REPLY]), tmp_path)
    await gw.json("p1", OverviewDraft, tier=ModelTier.MAIN, purpose="t")
    clock.now += 5
    await gw.json("p2", OverviewDraft, tier=ModelTier.MAIN, purpose="t")
    assert clock.slept == [8.0]
    await gw.json("p3", OverviewDraft, tier=ModelTier.CHECK, purpose="t")  # other model: own allowance
    assert clock.slept == [8.0]


async def test_one_429_waits_a_full_minute_then_retries(tmp_path):
    provider = Provider([RateLimited("slow down", attempts=4), REPLY])
    gw, clock = make(provider, tmp_path)
    assert await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t") == REPLY
    assert 65.0 in clock.slept and len(provider.calls) == 2


async def test_two_429_in_a_row_means_the_day_is_used_up(tmp_path):
    provider = Provider([RateLimited("x", attempts=4), RateLimited("x", attempts=4)])
    gw, _ = make(provider, tmp_path)
    with pytest.raises(QuotaExhausted) as info:
        await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t")
    assert info.value.tier == "main" and len(provider.calls) == 2  # it stopped; it did not keep hammering


async def test_a_bad_reply_is_retried_once_then_raised(tmp_path):
    provider = Provider([LLMBadResponse("bad json"), REPLY])
    gw, _ = make(provider, tmp_path)
    assert await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t") == REPLY
    provider = Provider([LLMBadResponse("bad"), LLMBadResponse("bad")])
    gw, _ = make(provider, tmp_path / "other")
    with pytest.raises(LLMBadResponse):
        await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t")


class Swapping(Provider):
    """Answers with a different model than the one asked for (the client's fallback after an overload)."""

    async def generate_json(self, prompt, schema, *, purpose, anon_id, tier=ModelTier.MAIN, system=None):
        result = await super().generate_json(prompt, schema, purpose=purpose, anon_id=anon_id, tier=tier, system=system)
        return JsonResult(data=result.data, usage=Usage(model="fallback-model"))


async def test_a_reply_from_a_fallback_model_is_reported_but_never_cached(tmp_path):
    provider = Swapping([REPLY, REPLY])
    gw, _ = make(provider, tmp_path)
    await gw.json("p", OverviewDraft, tier=ModelTier.CHECK, purpose="t")
    assert gw.last_model["check"] == "fallback-model"
    await gw.json("p", OverviewDraft, tier=ModelTier.CHECK, purpose="t")
    assert len(provider.calls) == 2  # the first reply was not stored, so the second request went out again


async def test_last_model_is_tracked_per_tier_and_survives_a_cache_hit(tmp_path):
    gw, _ = make(Provider([REPLY, REPLY]), tmp_path)
    await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t")
    await gw.json("q", OverviewDraft, tier=ModelTier.CHECK, purpose="t")
    assert gw.last_model == {"main": "model-main", "check": "model-check"}
    await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t")  # cache hit
    assert gw.last_model["main"] == "model-main"


async def test_other_provider_errors_propagate_at_once(tmp_path):
    provider = Provider([LLMApiError("server", status=500)])
    gw, _ = make(provider, tmp_path)
    with pytest.raises(LLMApiError):
        await gw.json("p", OverviewDraft, tier=ModelTier.MAIN, purpose="t")
    assert len(provider.calls) == 1
