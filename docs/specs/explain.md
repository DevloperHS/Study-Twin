# Spec: explain (select to explain)

Owner paths: `apps/api/explain/**`, `apps/api/tests/{unit,integration}/explain/**`, this file.
Source: PRD 2.8, 2.10, 2.11, 4.8, 4.9, 4.11, US-4, US-5; `docs/specs/llm.md`, `events_audit.md`, `content_topic.md`, `db.md`.

## 1. Objective

A student taps a word, formula, line or concept in an approved lesson block and gets a short explanation
built from the approved lesson content. The AI explains, it never replaces the lesson, and it never writes a
score or a state (PRD 2.10, 4.8). When the AI is slow, failing, over a limit or blocked by the privacy guard, the
student gets the written lesson text, labelled as reviewed by a person, with HTTP 200.

Success means:

- The tap points to an exact approved block. Selection offsets are checked against that block's real text; anything
  outside it is refused (422). Draft, checks_passed and pulled blocks and concepts are never explained (404).
- The model gets the approved content as its only source, an anonymous id, and no personal data.
- Repeat requests are served from the shared cache without a model call and without using the student's limit.
- Every AI failure ends as a 200 fallback, never a 500.
- The response says which lesson blocks the answer used (US-5) and is labelled `AI explanation`.

## 2. Commands

```
cd apps/api
uv run pytest tests -q -k explain
```

## 3. Structure

```
apps/api/explain/
  schemas.py     request and response models
  selection.py   check a selection against the block text -> the selected text
  prompt.py      prompt builder: approved content as the source (pure)
  cache.py       DbExplanationCache over the explanation_cache table
  service.py     the pipeline (ExplainService)
  router.py      `router` (POST /api/v1/explain) and `get_explain_service`
```

## 4. API

`POST /api/v1/explain`, bearer token, consent required (`require_consent` is a dependency of the route itself).

Request:

```json
{"block_id": "<uuid>",
 "selection": {"start": 0, "end": 5, "kind": "word|formula|line|concept"}  OR  {"term_id": "f0" | "<concept uuid>"},
 "mode": "explain|simpler|steps|example",
 "level": "basic|standard|advanced"}
```

`level` is optional (default `standard`). Unknown fields are rejected. Offsets are Python string indexes (code points)
of the block `body`, `start` inclusive and `end` exclusive.

Selection rules (422 `selection_invalid`): `0 <= start < end <= len(body)`; selected text is not blank and at most 600
characters; `word` has no whitespace and at most 60 characters; `line` has no newline; `concept` has no newline and at
most 100 characters; `formula` needs a formula block or a span inside one `$...$` of a text block. Diagram blocks cannot
be explained. `term_id` is `f<N>` (the N-th `$...$` formula of the block, `f0` for a formula block) or the id of the
block's own concept or one of its approved prerequisites.

Response 200 (AI answer):

```json
{"text": "...", "label": "AI explanation", "source_block_ids": ["<uuid>", ...],
 "from_cache": false, "fallback": false, "reason": null, "has_numbers": true}
```

Response 200 (fallback): `{"text": "<lesson text>", "label": "Reviewed by a person", "source_block_ids": ["<block>"],
"from_cache": false, "fallback": true, "reason": "limit" | "unavailable", "has_numbers": false}`.
`limit`: `LimitReached` or the provider's 429. `unavailable`: timeout, any other `LLMError`, `PrivacyViolation`,
a missing key. Other errors: 401 no token, 403 no consent, 404 `not_found`, 422 `selection_invalid` or `invalid_request`.

## 5. Pipeline (in this order)

1. Fetch the APPROVED block, its APPROVED concept and the concept's approved blocks. Anything else is 404.
2. Check the selection against the block text.
3. Record `text_selected` and `explain_requested` (ids and offsets only, never the selected text), in one student transaction.
4. Check the cache (key: block, block version, level, variant = mode, and the selection). A hit returns at once.
5. `LimitGate.acquire` (per student per day, per minute, global cap) with `DbCounterStore`, keyed by the anonymous id.
6. Prompt builder, then `GeminiClient.generate_text` (MAIN tier, purpose `explain`). The client runs the privacy guard
   and logs the call through `DbAiCallSink`.
7. Store in the cache, return. Any failure at 5 or 6 returns the fallback.

## 6. Design decisions

- **Anonymous id.** `a` + first 40 hex of HMAC-SHA256(student id, salt from `ANON_ID_SALT`). Stable, not reversible without
  the salt, and it matches the llm guard. The student id and the auth id never leave.
- **Source.** The selected block comes first, then the concept's other approved text and formula blocks in lesson order,
  up to 8000 characters. A context block that holds an email or phone number is left out of the prompt (and not listed
  as a source). If the selected block or the selection holds one, the request goes to the fallback and nothing is sent.
- **Cache vs selection.** The `explanation_cache` primary key has no selection column and we add no migration. One row
  per (block, version, level, variant) holds a JSON text: up to 24 answers, each keyed by selection (`kind:start:end` or
  `term:<id>`), oldest dropped first. A hit needs the same selection, so the answer to one word is never served for another.
  The text is generic lesson explanation only. No student id, no anonymous id, no selected text is stored. Cache lookups and
  stores happen after approved content was fetched, and a newer block version is a new key.
- **Why not the llm `ExplanationCache` protocol.** Its key has no block version and no selection. `DbExplanationCache` has the
  same get/put shape with those two added.
- **Limits.** A cache hit does not use the student's limit. Events are recorded for hits too.
- **Sanity layer.** Output is trimmed and capped at 4000 characters. If it contains a digit, `has_numbers` is true. The label is
  always `AI explanation`. We make no claim of being checked: number checks belong to the content pipeline.
- **No score writes.** This component writes only learning events, the cache and the AI call log.
- **Timeouts.** The default client uses a 45 second timeout (real main-model answers took about 30 seconds in testing) and 2 attempts.

## 7. Interfaces for other components

```python
from explain import router, ExplainService, get_explain_service, DbExplanationCache
```

The coordinator mounts `router` behind the consent gate. Tests (and any other wiring) replace the service with
`app.dependency_overrides[get_explain_service]`. Env: `GEMINI_API_KEY`, `GEMINI_MODEL_*`, `AI_*` limits, `ANON_ID_SALT`.

## 8. Boundaries

- Always: approved content only; check the selection; anonymous id only; log every call; fall back on any AI failure.
- Never: write a score or state from an AI answer; store student data in the cache; log prompts, keys or the selection.
- Not here: number checks (content pipeline), notes (search/notes component), the report button (events_audit).

## 9. Tasks (one commit each, RED test first)

1. Spec.
2. Selection check (unit).
3. Prompt builder (unit).
4. DbExplanationCache (integration).
5. Pipeline and route: refusals and real failure paths (limit gate at 0, unreachable port, missing key, privacy guard).
6. Real Gemini tests: one module fixture makes 3 real calls, many tests assert on the results.
7. Review and simplify.

## 10. Review notes (final)

- Checked: selection is validated against the real block text before any event, cache read or model call; unapproved
  blocks and concepts give 404 (the code filter and the database row-level policy both apply); the prompt, events,
  cache and logs hold no student id, auth id, email or phone; the privacy guard runs before the limit is used.
- Mutation check: turning off the cache lookup fails the cache tests. Turning off the code-level `approved` filter does
  not fail a test, because the database policy still hides unapproved rows from the app role (two locks, one tested).
- Real Gemini: `gemini-3.8-flash` was not served for this key during development and the client fell back to
  `gemini-3.6-flash` (llm component behaviour). Real answers took about 30 seconds. One early run ended as the
  `unavailable` fallback (provider error); a rerun passed. The real-call test module makes 3 real calls per run (explain, simpler, a formula term); the repeats are cache hits.
- Known gaps: `LimitGate` check-then-add can overshoot by racing requests across processes (events_audit note). The
  `concept` selection kind only checks shape (one short line inside the block), not that the text names a concept.
  Offsets are code points; a browser client using UTF-16 offsets must convert for text with astral characters.
  The `ANON_ID_SALT` default is a development value: set it in production.
- The `explanation_cache` row for one block, level and mode holds up to 24 selections; a block that is edited gets a new
  version and so a new cache row.

- Tests use no fake model. Failure paths are real: a `LimitGate` at limit 0, a client pointed at a port nobody listens on,
  no client, and the privacy guard. Tests that need an answer skip only when the key is absent or the real call failed
  at the provider (a failed `ai_calls` row); any other fallback fails them.
