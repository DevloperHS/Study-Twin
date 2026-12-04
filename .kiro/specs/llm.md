# Spec: llm (the AI layer)

Owner paths: `apps/api/llm/**`, `apps/api/tests/{unit,integration}/llm/**`, this file.
Source: PRD 2.10, 2.11, 4.4, 4.8, 4.9, 4.11. SDK facts checked against the installed `google-genai` 3.6.1 package (types, errors, `HttpOptions`) and the Gemini API docs.

## 1. Objective

One small, provider independent layer that every other component uses to call an AI model. The AI never grades or decides mastery (PRD 2.10); this layer only moves text, JSON and vectors, and enforces privacy, limits, caching and logging. When anything fails or a limit is hit, callers fall back to the written lesson.

## 2. Public API (imported by other components)

```
from llm import (
    LLMClient, GeminiClient, LLMSettings, EMBED_DIM, ModelTier,
    TextResult, JsonResult, EmbedResult,
    LLMError, RateLimited, LLMTimeout, LLMApiError, LLMBadResponse, ModelNotFound,
    LimitReached, PrivacyViolation,
    ensure_no_personal_data, contains_personal_data, validate_anon_id,
    CacheKey, CachedExplanation, ExplanationCache, InMemoryExplanationCache,
    Limits, LimitGate, CounterStore, InMemoryCounterStore,
    AICallRecord, AICallSink, InMemoryAICallSink,
)
```

`LLMClient` (Protocol, async):
- `generate_text(prompt, *, purpose, anon_id, tier=MAIN, system=None) -> TextResult`
- `generate_json(prompt, schema, *, purpose, anon_id, tier=MAIN, system=None) -> JsonResult[T]`
- `embed(texts, *, purpose, anon_id=None, task_type=None) -> EmbedResult`

Callers pass an anonymous id only. Emails and phone numbers are refused before any network call.

## 3. Requirements and acceptance criteria

| # | Requirement | Acceptance |
|---|---|---|
| R1 | Models from env: MAIN, SMALL, CHECK, EMBED, defaults as in `.env.example` | Settings load from a mapping; defaults match the PRD |
| R2 | CHECK model falls back to `gemini-3.6-flash` when the API says the model is not found; remembered afterwards | Local server returns 404 for the first model, 200 for the fallback; call succeeds, record shows the fallback model |
| R3 | Key from `GEMINI_API_KEY`; never logged, never in repr or error text | `repr(settings)` and raised errors hold no key |
| R4 | HTTP 429: slow exponential backoff (honours `Retry-After`), then typed `RateLimited` | Server returns 429 N times then 200: success; always 429: `RateLimited` after the attempt budget, with measured sleeps |
| R5 | Timeouts and API errors typed (`LLMTimeout`, `LLMApiError` with status, `ModelNotFound`) | Server that hangs, returns 500, 400, 404 |
| R6 | JSON output validated against a Pydantic schema | Valid body parses; invalid raises `LLMBadResponse` |
| R7 | Embeddings request `EMBED_DIM` dimensions (default 768, one constant in `llm/config.py`) | Request body seen by the server has `outputDimensionality` 768; wrong sized reply raises `LLMBadResponse` |
| R8 | Explanation cache keyed by (concept id, block id, level, style); interface plus in-process implementation | Hit, miss, key separation, size bound |
| R9 | Limits: per-student per-day explanations, per-student requests per minute, global daily call cap. Injectable clock and counter store. Raises `LimitReached` | Boundary tests with a fake clock: N allowed, N+1 refused, resets at the boundary, students independent, a refused call consumes nothing |
| R10 | `AICallRecord` per model call: model name and version, purpose, token counts, cost 0, anonymous id, time, outcome. No prompt text, no personal data | Sink receives one record per call, including failed calls |
| R11 | Privacy guard refuses emails and phone numbers; anonymous id must look like an id | Positive and negative cases, including numbers that are not phones |
| R12 | Real Gemini smoke tests marked `gemini`, run only when `GEMINI_API_KEY` is set | Skipped otherwise and reported as not run |

## 4. Design

- `config.py`: `EMBED_DIM`, `ModelTier`, `LLMSettings` (frozen dataclass, `from_env`, key hidden from repr), retry knobs.
- `errors.py`: typed error tree rooted at `LLMError`. `LimitReached` and `PrivacyViolation` derive from it too, so a caller can catch one base and show the written lesson.
- `privacy.py`: regex guard for emails and phone numbers.
- `calls.py`: `AICallRecord`, `AICallSink` protocol, in-memory sink.
- `cache.py`: `CacheKey`, `ExplanationCache` protocol (async), `InMemoryExplanationCache` (bounded).
- `limits.py`: `Limits.from_env`, `CounterStore` protocol, `InMemoryCounterStore`, `LimitGate.acquire`. The per-student day uses Asia/Kolkata. The global cap uses America/Los_Angeles, matching Google's reset at midnight Pacific.
- `gemini.py`: `GeminiClient` over `client.aio.models`. The SDK's own retry is left off; we own the backoff so it is typed and testable. `HttpOptions(base_url, timeout)` lets tests point at a local server.
- The client does not enforce limits or the cache itself. Callers (explain) check `LimitGate` and the cache, then call the client. The content pipeline uses the client without the per-student limits.

## 5. Boundaries

- Always: run text through the privacy guard before sending; log every call; type every failure.
- Never: log or store prompts, keys or responses in the call record; put a key in a URL, the repo or test output; import from other components.
- Not here: prompt builders (explain), DB sink and DB cache (integration step).

## 6. Tasks (one commit each)

1. Scaffold package, config, errors.
2. Privacy guard.
3. Cache.
4. Limits.
5. AI call record and sink.
6. GeminiClient (text, JSON, embed, backoff, fallback) with tests against a real local HTTP server.
7. Gemini-marked tests (real API).
8. Review and simplify.

## 7. Testing

Unit tests run real code. `GeminiClient` is exercised through the real SDK against a real local HTTP server (`tests/integration/llm/fake_gemini_server.py`) returning genuine 200, 429, 500, 404 and hanging responses. Tests marked `gemini` call the real API.

Run: `cd apps/api && uv run pytest tests -q -k llm`

## 8. Review notes (final)

- Known gaps: the `gemini`-marked tests were written but not run (no key in the build environment). Real response shapes for `gemini-embedding-2` and `gemini-4-hydrogen` are unverified against the live API.
- Embeddings are scaled to unit length after the API call, because reduced size vectors are not unit length by themselves.
- Only HTTP 429 and 503 are retried (slow exponential backoff, `Retry-After` honoured and capped). Other errors fail at once with a typed error.
- A reply that is empty or blocked raises `LLMBadResponse`; the call is still logged.
- The shared `apps/api/pyproject.toml` was created here with `google-genai`, `pydantic`, `tzdata`, `pytest`, `pytest-asyncio` and pytest settings (`asyncio_mode=auto`, `--import-mode=importlib`, `gemini` marker). Merge with the scaffold from other components.
