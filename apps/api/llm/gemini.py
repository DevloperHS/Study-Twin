"""Gemini implementation of LLMClient, on the google-genai SDK (async client).

SDK facts used (checked in the installed package and the Gemini API docs):
- `genai.Client(api_key=..., http_options=types.HttpOptions(base_url=..., timeout=<ms>))`
- `client.aio.models.generate_content(model=, contents=, config=types.GenerateContentConfig(...))`
- `client.aio.models.embed_content(model=, contents=[...], config=types.EmbedContentConfig(output_dimensionality=))`
- structured output: `response_mime_type="application/json"` plus `response_schema=<pydantic class>`
- failures raise `google.genai.errors.APIError` (`.code`, `.response`); `ClientError` is 4xx, `ServerError` is 5xx.
The SDK's own retry is left off. This module owns the backoff so failures are typed and testable.
"""

from __future__ import annotations

import asyncio
import math
from collections.abc import Awaitable, Callable, Sequence
from typing import Any, TypeVar

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, ValidationError

from llm.calls import AICallRecord, AICallSink, Outcome
from llm.client import EmbedResult, JsonResult, TextResult, Usage
from llm.config import LLMSettings, ModelTier
from llm.errors import (
    LLMApiError,
    LLMBadResponse,
    LLMError,
    LLMTimeout,
    ModelNotFound,
    RateLimited,
)
from llm.privacy import ensure_no_personal_data, validate_anon_id

T = TypeVar("T", bound=BaseModel)
R = TypeVar("R")

_RETRY_STATUSES = frozenset({429, 503})
_EMBED_BATCH = 100  # the API accepts up to 100 texts per embed request
_OUTCOME = {RateLimited: "rate_limited", LLMTimeout: "timeout", LLMBadResponse: "bad_response"}


class _NullSink:
    def record(self, call: AICallRecord) -> None:
        pass


def _is_timeout(exc: BaseException) -> bool:
    if isinstance(exc, TimeoutError):
        return True
    while exc is not None:
        if "Timeout" in type(exc).__name__:  # httpx and httpx2 timeout classes
            return True
        exc = exc.__cause__ or exc.__context__
    return False


def _retry_after(exc: genai_errors.APIError) -> float | None:
    headers = getattr(exc.response, "headers", None)
    value = headers.get("retry-after") if headers is not None else None
    try:
        seconds = float(value)
    except (TypeError, ValueError):
        return None
    return seconds if math.isfinite(seconds) and seconds >= 0 else None


class GeminiClient:
    def __init__(
        self,
        settings: LLMSettings,
        *,
        sink: AICallSink | None = None,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        if not settings.api_key:
            raise ValueError("GEMINI_API_KEY is not set")
        self._settings = settings
        self._sink = sink or _NullSink()
        self._sleep = sleep
        self._fallen_back: dict[ModelTier, str] = {}  # tier -> fallback model, once the first is gone
        self._client = genai.Client(
            api_key=settings.api_key,
            http_options=types.HttpOptions(
                base_url=settings.base_url,
                timeout=int(settings.timeout_seconds * 1000),
            ),
        )

    async def aclose(self) -> None:
        await self._client.aio.aclose()

    # ---- public API -------------------------------------------------------------

    async def generate_text(
        self,
        prompt: str,
        *,
        purpose: str,
        anon_id: str,
        tier: ModelTier = ModelTier.MAIN,
        system: str | None = None,
    ) -> TextResult:
        ensure_no_personal_data(prompt, system)
        validate_anon_id(anon_id)
        config = types.GenerateContentConfig(system_instruction=system)
        text, usage = await self._generate(prompt, config, tier, purpose, anon_id)
        return TextResult(text=text, usage=usage)

    async def generate_json(
        self,
        prompt: str,
        schema: type[T],
        *,
        purpose: str,
        anon_id: str,
        tier: ModelTier = ModelTier.MAIN,
        system: str | None = None,
    ) -> JsonResult[T]:
        ensure_no_personal_data(prompt, system)
        validate_anon_id(anon_id)
        config = types.GenerateContentConfig(
            system_instruction=system,
            response_mime_type="application/json",
            response_schema=schema,
        )

        def parse(text: str) -> T:
            try:
                return schema.model_validate_json(text)
            except ValidationError as exc:
                raise LLMBadResponse(f"reply did not match schema {schema.__name__}") from exc

        text, usage = await self._generate(prompt, config, tier, purpose, anon_id)
        return JsonResult(data=parse(text), usage=usage)

    async def embed(
        self,
        texts: Sequence[str],
        *,
        purpose: str,
        anon_id: str | None = None,
        task_type: str | None = None,
    ) -> EmbedResult:
        ensure_no_personal_data(*texts)
        if anon_id is not None:
            validate_anon_id(anon_id)
        model = self._settings.model_embed
        dim = self._settings.embed_dim
        config = types.EmbedContentConfig(output_dimensionality=dim, task_type=task_type)
        vectors: list[list[float]] = []
        input_tokens = 0
        for start in range(0, len(texts), _EMBED_BATCH):
            batch = list(texts[start : start + _EMBED_BATCH])

            async def call(m: str, batch=batch):
                return await self._client.aio.models.embed_content(
                    model=m,
                    # one Content per text: a bare list of strings is merged into ONE vector
                    contents=[types.Content(parts=[types.Part(text=t)]) for t in batch],
                    config=config,
                )

            resp, usage = await self._logged(call, model, purpose, anon_id, self._embed_usage)
            input_tokens += usage.input_tokens
            got = resp.embeddings or []
            if len(got) != len(batch) or any(len(e.values or []) != dim for e in got):
                raise LLMBadResponse(f"embedding reply is not {len(batch)} vectors of {dim} numbers")
            vectors.extend(_unit(e.values) for e in got)
        return EmbedResult(vectors=vectors, usage=Usage(model=model, input_tokens=input_tokens))

    # ---- internals --------------------------------------------------------------

    async def _generate(
        self,
        prompt: str,
        config: types.GenerateContentConfig,
        tier: ModelTier,
        purpose: str,
        anon_id: str,
    ) -> tuple[str, Usage]:
        async def call(model: str):
            return await self._client.aio.models.generate_content(model=model, contents=prompt, config=config)

        resp, usage = await self._logged(call, self._model_for(tier), purpose, anon_id, self._gen_usage, tier)
        if not resp.text:
            raise LLMBadResponse("the model returned no text (empty or blocked)")
        return resp.text, usage

    def _model_for(self, tier: ModelTier) -> str:
        return self._fallen_back.get(tier) or self._settings.model_for(tier)

    @staticmethod
    def _gen_usage(resp: Any, model: str) -> Usage:
        u = resp.usage_metadata
        return Usage(
            model=model,
            model_version=resp.model_version,
            input_tokens=(u.prompt_token_count or 0) if u else 0,
            output_tokens=((u.candidates_token_count or 0) + (u.thoughts_token_count or 0)) if u else 0,
        )

    @staticmethod
    def _embed_usage(resp: Any, model: str) -> Usage:
        u = resp.usage_metadata
        return Usage(model=model, input_tokens=int(getattr(u, "prompt_token_count", 0) or 0))

    async def _logged(
        self,
        call: Callable[[str], Awaitable[R]],
        model: str,
        purpose: str,
        anon_id: str | None,
        usage_of: Callable[[Any, str], Usage],
        tier: ModelTier | None = None,
    ) -> tuple[R, Usage]:
        """Run one model call with retries and the model fallback, and write one log record."""
        used = model
        try:
            try:
                resp = await self._with_backoff(call, model)
            except (ModelNotFound, LLMApiError) as first:
                if isinstance(first, LLMApiError) and first.status != 503:
                    raise
                fallback = self._settings.fallback_for(tier) if tier else None
                if not fallback or fallback == model:
                    raise
                used = fallback
                resp = await self._with_backoff(call, fallback)
                if isinstance(first, ModelNotFound):  # an overload is temporary, a missing model is not
                    self._fallen_back[tier] = fallback
        except LLMError as exc:
            outcome: Outcome = _OUTCOME.get(type(exc), "api_error")  # type: ignore[assignment]
            self._sink.record(AICallRecord(used, None, purpose, anon_id, outcome=outcome))
            raise
        usage = usage_of(resp, used)
        self._sink.record(
            AICallRecord(used, usage.model_version, purpose, anon_id, usage.input_tokens, usage.output_tokens)
        )
        return resp, usage

    async def _with_backoff(self, call: Callable[[str], Awaitable[R]], model: str) -> R:
        policy = self._settings.retry
        attempt = 0
        while True:
            attempt += 1
            try:
                return await call(model)
            except genai_errors.APIError as exc:
                if exc.code in _RETRY_STATUSES and attempt < policy.attempts:
                    hinted = _retry_after(exc)
                    delay = policy.delay(attempt)
                    await self._sleep(min(max(delay, hinted or 0.0), policy.max_delay))
                    continue
                raise self._typed(exc, attempt) from None
            except LLMError:
                raise
            except Exception as exc:
                if _is_timeout(exc):
                    raise LLMTimeout("the AI provider did not answer in time") from None
                raise LLMApiError(
                    f"network error talking to the AI provider ({type(exc).__name__})", status=0
                ) from None

    @staticmethod
    def _typed(exc: genai_errors.APIError, attempts: int) -> LLMError:
        # Messages come from the provider; the key is sent in a header, never in these texts.
        if exc.code == 429:
            return RateLimited(
                "the AI provider keeps answering 429 (rate limit)",
                attempts=attempts,
                retry_after=_retry_after(exc),
            )
        if exc.code == 404:
            return ModelNotFound(f"model not found: {exc.message}", status=404)
        return LLMApiError(f"AI provider error {exc.code}: {exc.message}", status=exc.code)


def _unit(values: list[float]) -> list[float]:
    """Scale to length 1. Reduced size embeddings are not unit length by themselves."""
    norm = math.sqrt(sum(v * v for v in values))
    return [v / norm for v in values] if norm else list(values)
