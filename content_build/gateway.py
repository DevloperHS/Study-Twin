"""Rate aware access to the model: disk cache, spacing between calls, a wait on 429, a clean stop on quota.

The free tier is about 5 requests a minute and 20 a day per model. This module never loops on a limit: one 429 earns
one full-minute wait and one retry; a second 429 is read as "the day is used up" and raises QuotaExhausted.
"""

from __future__ import annotations

import asyncio
import time
from collections import Counter
from collections.abc import Awaitable, Callable
from typing import TypeVar

from llm import LLMClient, LLMError, ModelTier, RateLimited
from llm.errors import LLMBadResponse
from pydantic import BaseModel

from content_build.store import ResponseCache, request_key

T = TypeVar("T", bound=BaseModel)
ANON_ID = "content-build"  # the pipeline sends lesson text only, never anything about a person


class QuotaExhausted(Exception):
    def __init__(self, tier: str) -> None:
        super().__init__(f"the free quota for the {tier} model is used up")
        self.tier = tier


class Gateway:
    def __init__(
        self,
        client: LLMClient,
        cache: ResponseCache,
        *,
        model_for: Callable[[ModelTier], str],
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
        min_interval: float = 13.0,  # 5 a minute is one every 12 s; a second of margin
        minute_wait: float = 65.0,
    ) -> None:
        self._client, self._cache, self._model_for = client, cache, model_for
        self._clock, self._sleep = clock, sleep
        self._min_interval, self._minute_wait = min_interval, minute_wait
        self._last: dict[str, float] = {}
        self.calls: Counter[str] = Counter()
        self.cache_hits = 0
        self.last_model: dict[str, str] = {}  # tier -> the model that gave the latest reply

    async def json(
        self, prompt: str, schema: type[T], *, tier: ModelTier, purpose: str, system: str | None = None
    ) -> T:
        wanted = self._model_for(tier)
        key = request_key(tier.value, wanted, system, prompt, schema.__name__)
        hit = self._cache.get(key)
        if hit is not None:
            try:
                data = schema.model_validate_json(hit["text"])
            except (KeyError, ValueError):
                pass  # a damaged cache entry is treated as a miss
            else:
                self.cache_hits += 1
                self.last_model[tier.value] = hit.get("model", wanted)
                return data
        result = await self._call(prompt, schema, tier, purpose, system)
        self.last_model[tier.value] = result.usage.model
        if result.usage.model == wanted:  # a reply from the client's fallback model is used once, not remembered
            self._cache.put(key, {"model": wanted, "text": result.data.model_dump_json()})
        return result.data

    async def _call(self, prompt, schema, tier, purpose, system):
        waited_a_minute = retried_bad_reply = False
        while True:
            await self._pace(tier.value)
            try:
                result = await self._client.generate_json(
                    prompt, schema, purpose=purpose, anon_id=ANON_ID, tier=tier, system=system)
            except RateLimited:
                if waited_a_minute:
                    raise QuotaExhausted(tier.value) from None
                waited_a_minute = True
                await self._sleep(self._minute_wait)
                continue
            except LLMBadResponse:
                if retried_bad_reply:
                    raise
                retried_bad_reply = True
                continue
            except LLMError:
                raise
            finally:
                self._last[tier.value] = self._clock()
            self.calls[tier.value] += 1
            return result

    async def _pace(self, tier: str) -> None:
        last = self._last.get(tier)
        if last is not None:
            gap = self._min_interval - (self._clock() - last)
            if gap > 0:
                await self._sleep(gap)
