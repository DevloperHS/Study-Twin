# Spec: learner_model component

Source: `docs/PRD-v7.md` 2.4, 2.5, 2.6, 4.3, 4.5, 4.7, 4.8, 4.10 and `docs/specs/00-overview.md`.
Code: `apps/api/learner_model/`. Maths: `apps/api/core` only.

## 1. Objective

Turn evidence (graded attempts) into the learner model and keep it in `mastery_states`. This
component is the database glue around `core`: it never computes a score, a mastery number or a
state itself, and the AI never writes to it.

Success means:

- Every graded answer is saved once (idempotent by attempt id) and the concept's mastery, evidence
  count, last practised time and state follow from it, using `core.bkt_update` and `core.concept_state`.
- The first diagnostic gives a **provisional** estimate, shown with how much evidence it rests on.
- One call handles the A, B and C results of a concept and returns the new state.
- The map reads every concept with mastery, state, evidence, provisional flag, last practised, and
  whether a weak concept was **carried forward**. It never states a weakness as a fact.
- `mastery_states` can always be rebuilt from the attempts (PRD 4.8).

## 2. Commands

```
cd apps/api
uv run pytest tests -q -k learner_model
```

Integration tests build a throwaway migrated Postgres database (real migrations, real app role),
sign real JWTs and call the real app. No mocks.

## 3. Structure

```
apps/api/learner_model/
  fold.py       PURE: attempts + beliefs -> mastery, state, evidence line (calls core only)
  schemas.py    AttemptIn, ConceptStatus, responses
  service.py    record_attempt, apply_diagnostic, apply_topic_test, refresh_concept,
                rebuild_mastery_from_events (the DB glue)
  read.py       learner_map, concept_status, concept_detail
  router.py     `router` (prefix /api/v1)
apps/api/tests/unit/learner_model/   apps/api/tests/integration/learner_model/
```

## 4. Public interface (what other components import)

```python
from learner_model.schemas import AttemptIn, ConceptStatus
from learner_model.service import (record_attempt, apply_diagnostic, apply_topic_test,
                                   refresh_concept, rebuild_mastery_from_events)
from learner_model.read import learner_map, concept_status
from learner_model.router import router
```

All functions take a `Session` from `db.session.student_session` (the caller owns the transaction)
and a `uuid.UUID` student id from the token.

- `record_attempt(session, student_id, attempt: AttemptIn) -> ConceptStatus`
- `apply_diagnostic(session, student_id, results: list[AttemptIn]) -> list[ConceptStatus]` (one per concept touched)
- `apply_topic_test(session, student_id, concept_id, results: list[AttemptIn]) -> ConceptStatus`
  (exactly one result for each of purposes A, B, C; each question must belong to the concept)
- `refresh_concept(session, student_id, concept_id) -> ConceptStatus` for when beliefs change
  (the misconception component calls it after it confirms or resolves a belief)
- `rebuild_mastery_from_events(session, student_id) -> int` (concepts rebuilt)
- `learner_map(session, student_id, chapter_id=None) -> list[ConceptStatus]`
- `concept_status(session, student_id, concept_id) -> ConceptStatus | None`
- `concept_detail(session, student_id, concept_id) -> ConceptDetail | None` (status plus beliefs, used by the route)

Errors raised are `common.errors.ApiError`: 404 `question_not_found`, 409 `attempt_id_taken`, 422 `invalid_diagnostic` or `invalid_topic_test`.

`AttemptIn`: `attempt_id` (UUID chosen by the caller, the idempotency key), `question_id`, `correct`,
`score` (0..1), `response` (JSON object), `confidence` (guessing / fairly_sure / certain, optional),
`response_ms`, `hints_used`, `session_id`, `occurred_at` (timezone aware, default now),
`context` (`diagnostic` | `topic_test` | `review`, default `topic_test`).

## 5. Routes (under `/api/v1`, Bearer token and consent required)

| Method and path | Response |
|---|---|
| `GET /learner/map?chapter_id=` | `{chapter_id, concepts: [ConceptStatus]}` |
| `GET /learner/concepts/{concept_id}` | `ConceptStatus` plus `beliefs: [{belief_key, hypothesis, status, confidence, evidence_count}]`; 404 `concept_not_found` |

`ConceptStatus` JSON: `concept_id, slug, name, subject, chapter, mastery (0..1, null when not seen),
state (not_seen|shaky|understood|solid), evidence_count, wrong_count, provisional, last_practised_at,
carried_forward, estimate_confidence (low|medium|high), evidence_note`.

Attempts are written by the assessment component calling the service. There is no public write route.

## 6. Design decisions

- **Where the facts live.** `attempts` has no concept, purpose or context column and we may not add
  migrations. `record_attempt` looks the question up once (approved questions only) and keeps a snapshot
  in the attempt's own `response` JSON under the reserved key `_lm`
  (`{concept_id, purpose, context}`). A later pulled question therefore never changes the history.
  The caller's `response` may not use `_lm`.
- **One code path.** After an attempt is stored, the concept is recomputed by replaying its attempts in
  order (`created_at`, then id) through `fold.py`. Incremental, out-of-order and rebuild are the same
  function, so "rebuild equals incremental" holds by construction and is also tested against a
  deliberately damaged table. Per concept attempt counts are tiny, so replay is cheap.
- **Order.** `attempts.created_at` is set to `occurred_at` so the order is the evidence order.
- **Idempotency and races.** A per-(student, concept) advisory transaction lock is taken before the
  duplicate check and insert. A repeated attempt id changes nothing and returns the current status.
  An id owned by another student is a 409 (`attempt_id_taken`).
- **Confidence.** Missing confidence is treated as `fairly_sure` for BKT (weight 1.0). Wrong with
  `certain` weighs more, as `core.bkt` defines.
- **Question C.** `c_passed_at` is the time the current unbroken run of passed C attempts began. A
  later failed C resets it (and `misconception_passed` becomes false); a later pass starts a new run.
- **Review passes.** Every passed attempt of the concept is a candidate review pass time. `core`
  applies the 2-day rule, so the gap is computed in one place only.
- **Beliefs.** Read from `misconceptions` (status, belief key). Only `confirmed` blocks Understood.
  This component never writes `misconceptions`.
- **Provisional.** True when there is evidence and either every attempt was a diagnostic, or there
  are fewer than 3 answers. The evidence count is always returned.
- **Carried forward.** The topic test is finished when the concept has non-diagnostic attempts for
  A, B and C. Finished and state `shaky` means carried forward (PRD 2.5 "moving on").
- **Wording.** `evidence_note` states counts and says the estimate may change, for example
  "Based on 4 answers, 3 of them wrong. This is an early estimate and may change." It never says
  "you do not understand X".
- **chapter_id** is the `concepts.chapter` text (there is no chapter table).
- **Content visibility.** Reads go through the app role, so only approved concepts appear.

## 7. Boundaries

- Always: scope every student query with `scoped()`, run inside `student_session`, use `core` for maths.
- Never: write a score or state from the AI path, edit `core`, add a migration, write `misconceptions`
  or `learning_events`, accept a student id from a body or query.

## 8. Tasks (each: failing test first, then code, then commit)

1. Spec (this file).
2. `fold.py` pure fold, unit and property tests.
3. `AttemptIn`, `record_attempt`, integration harness, idempotency.
4. `apply_diagnostic` and the provisional flag.
5. `apply_topic_test` and the Chain Rule story (3 wrong of 4, Shaky, carried forward).
6. `learner_map`, `concept_status`, carried-forward and evidence line.
7. `rebuild_mastery_from_events`.
8. Router, token and consent gate, student isolation.
9. Hypothesis property tests against the real database.
10. Review and simplify.

## 9. Acceptance

All tests pass; mastery stays in [0,1] over random attempt sequences in the real database; a concept is
never Understood or Solid unless the 2.4 rule holds; resubmitting an attempt changes nothing; rebuild
equals incremental; two real students never see each other's rows; a diagnostic alone leaves the
estimate provisional; the Chain Rule story gives Shaky and carried forward.
