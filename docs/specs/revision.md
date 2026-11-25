# Spec: revision component

Source: `docs/PRD-v7.md` 2.7, US-12 to US-15, 4.5, 4.7 (`revision_plans`), 4.8, 4.10 (loop test),
`docs/specs/core.md` 5b and `docs/specs/db.md`. Code: `apps/api/revision/`.

## 1. Objective

Database glue around the pure rules in `core.forgetting`, `core.refresher` and `core.schemas`. It
decides, when a student opens the app or a topic, what is due, which weak prerequisites get a short
refresher, and why. No background jobs: everything is computed on request.

Success means:

- "Due today" lists every practised concept whose recall probability is below the due threshold,
  weakest first, each with a plain-words "Why this?" built from the student's real attempts.
- Opening a topic returns at most 2 refreshers per study session, however many times it is called,
  however the session id is forged, and however many requests run at once.
- A prerequisite that is Not seen is never refreshed.
- A reviewed item lasts longer after a correct review and resets after a failure.
- A chapter revision set collects missed questions, low-mastery concepts, saved notes and wrong
  beliefs that keep coming back.
- A student never sees or changes another student's rows.

## 2. Commands

```
cd apps/api
uv run pytest tests -q -k revision
```

Integration tests build a throwaway migrated database (real migrations, real roles), sign real JWTs
and call the real routes through the FastAPI TestClient. No mocks.

## 3. Structure

```
apps/api/revision/
  schemas.py     Pydantic response and request models
  memory.py      history of a concept (attempts + review events) replayed through core.forgetting
  reasons.py     "Why this?" text built from attempt counts
  due.py         due_today, why, plan upsert
  review.py      review_result
  refreshers.py  refreshers_for_topic (cap, lock, kind choice, refresher_shown event)
  chapter.py     chapter_revision_set
  router.py      `router` (prefix /api/v1), behind require_consent
apps/api/tests/unit/revision/  apps/api/tests/integration/revision/
```

## 4. Design decisions

- **No new tables or columns.** There is no stability column, so the memory of a concept is
  rebuilt by replaying its history oldest first through `core.forgetting`: `initial_memory` at the
  first event, then `review` for each later one. History is the student's `attempts` for that
  concept (joined through `questions`) plus review events (below). Difficulty is
  `(concepts.difficulty - 1) / 4`. A missing confidence counts as `fairly_sure`.
  If `mastery_states.last_practised_at` is later than the last event, it wins as "last practised".
- **Review events.** `review_result` appends a `learning_events` row of type `question_answered`
  with `details = {"source": "revision_review", "correct": bool, "confidence": str}` and the
  concept id. Learner-model or assessment code that counts `question_answered` events must filter
  on `details->>'source'` (reported to the coordinator). `refresher_shown` rows carry
  `{"kind", "block_id", "topic"}`. A per-concept advisory lock keeps two reviews of one concept from clashing.
- **Due.** `recall_probability < core.forgetting.DUE_THRESHOLD`. Needs a mastery row that is not
  `not_seen` and a last-practised time. Ordered by lowest recall, then concept id. Priority stored in
  `revision_plans` is `1 - recall`.
- **revision_plans.** `due_today` upserts one pending row per due concept (unique pending index:
  `INSERT ... ON CONFLICT`). Window: `due_from` = last practised + days until recall hits the
  threshold; `due_until` = `max(due_from, now)` + 1 day; `reason` = the Why this text.
  `review_result` marks the pending row done and writes the next pending row for the new window.
- **Reasons.** Shaky: `"{name} was shaky in {chapter} ({wrong} wrong of {total}). ..."`. The counts
  come from attempts rows. Due: appends how long ago it was practised. Refreshers use
  `core.refresher` text (ends with "You need it here.").
- **Refreshers.** Prerequisites are direct approved prerequisites (`db.content`). Candidates are
  built as `core.PrerequisiteStatus` (state from `mastery_states`, `due` from recall) and passed to
  `core.select_refreshers`. The cap is counted from `refresher_shown` events of that session
  (distinct concepts). Concepts already shown in the session are returned again when still needed
  (no new event, so the cap is not spent twice). A per-(student, session) Postgres advisory
  transaction lock serialises concurrent calls, so the cap holds under concurrency. The session id
  must belong to the student (404 otherwise). The caller cannot pass a cap.
- **Refresher kind** from approved lesson blocks of the prerequisite: block kinds map to
  `short_explanation` (text, formula, explanation), `diagram`, `worked_example` (example,
  worked_example), `numerical_problem` (problem, numerical, numerical_problem). Shaky prefers
  worked example, then short explanation, diagram, problem. Due-only prefers problem, then short
  explanation, worked example, diagram. No blocks: `lesson_reference` pointing at the concept.
- **Topic** is a concept id (uuid) or a chapter name (any other string): for a chapter, the
  prerequisites of its concepts that sit outside the chapter.
- **Chapter id** is the chapter name as stored on concepts, with optional `subject` to separate
  equal names.
- **Chapter set.** Missed questions: questions whose latest attempt was wrong (stem only, never the
  key). Low mastery: evidence exists and (`shaky` or mastery < 0.8). Notes: `saved_notes` of the
  chapter's concepts. Repeating beliefs: misconceptions not resolved with at least 2 evidence ids.
- **Why this?** `item_id` is a concept id (a due item or a refresher). 404 when the concept is
  Not seen or unknown, or when it is neither shaky nor due.
- **Clock.** Service functions take `now`; routes pass server time. The client never supplies it.

## 5. Routes (`/api/v1`, Bearer token, consent required)

| Route | Response |
|---|---|
| `GET /revision/due` | `{items: [{concept_id, name, chapter, subject, recall, priority, state, reason, due_from, due_until}]}` |
| `GET /revision/refreshers?concept_id=&session_id=` | `{refreshers: [{concept_id, name, chapter, reason, kind, block_id, body}], remaining}` (`concept_id` may also be a chapter name) |
| `GET /revision/chapters/{chapter_id}?subject=` | `{chapter, missed_questions, low_mastery, notes, repeating_beliefs}` |
| `GET /revision/why/{item_id}` | `{item_id, concept_id, name, reason, evidence: {wrong, total, chapter, days_since_practice, recall, state}}` |
| `POST /revision/review` body `{concept_id, correct, confidence}` | `{concept_id, stability_days, last_practised, next_review_at, recall}` |

Errors use the shared shape. 404 `not_found`, 404 `session_not_found`, 422 `invalid_request`.

## 6. Boundaries

- Always: scope every student query with `scoped()`, run in `student_session`.
- Never: touch `core`, add migrations, update or delete `learning_events`, read `answer_keys`, accept
  a student id, cap or time from the client.
- Ask first: new tables or columns (none needed so far).

## 7. Tasks (each: RED test run recorded, GREEN, commit)

1. Scaffold, conftest (throwaway DB, JWT, seed helpers), memory replay.
2. Reasons from real attempts.
3. `due_today` + plan upsert.
4. `review_result` (lengthens, then resets) and `why`.
5. `refreshers_for_topic` (cap, lock, kinds, event).
6. `chapter_revision_set`.
7. Router and HTTP tests (consent gate, isolation, forged session).
8. Property test (cap <= 2) and the Chain Rule loop.
9. Review and simplify.

## 8. Acceptance

All revision tests pass; due list ordering and threshold with a controllable `now`; at most 2
refreshers per session under 12 concurrent calls and forged session ids; reason numbers equal the
stored attempts; Not seen prerequisites never refreshed; memory lengthens then resets; chapter set
contents; two-student isolation; Hypothesis cap property; Chain Rule loop at database level.
