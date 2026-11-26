# Spec: assessment (diagnostics, topic tests, root-cause checks)

Source: `docs/PRD-v7.md` 2.5, 2.6, 2.10, 4.3, 4.8, 4.9, 4.10, US-2, US-7, US-9, US-11, US-12; shared contracts in
`docs/specs/00-overview.md`; the components it calls: `core.md` (5b), `db.md`, `content_topic.md`,
`events_audit.md`, `learner_model.md`, `misconception.md`, `revision.md`, `identity_consent.md`.
Code: `apps/api/assessment/`.

## 1. Objective

Serve short quizzes, grade them with code, and hand every graded answer to the components that own the
consequences. The AI is never involved. This component keeps one thing of its own: the state of a run
(which questions were served, which are answered, where to resume).

Success means:

- A diagnostic (3 questions on the chapter's key prerequisites) gives a provisional first guess; skipping
  is allowed and the app says what it then does not know.
- A topic test serves A (MCQ, 4 options), B (MSQ, 5) and C (MSQ, 5) per concept from approved questions only,
  and a student can finish it even when failing; finishing opens the next topic and carries weak concepts forward.
- A root-cause check (the concept failed twice) serves one short question per pending prerequisite and
  returns the chain and the likely root when the walk completes.
- Grading is exact: MCQ one decision; MSQ five decisions, `(right - wrong) / 5` floored at 0, pass at 0.6.
- The server decides everything: a client cannot answer twice, skip ahead, re-answer, or answer another
  student's run. The app can close mid-test and resume.
- No response before submit holds key material (answer, belief link, count of right options). After submit the
  student gets only "passed or not" and a coarse band.

## 2. Commands

```
cd apps/api
uv run pytest tests -q -k assessment
uv run pytest tests -q            # full suite
```

Integration tests build a throwaway migrated database (real migrations, app role), seed real approved content
through the owner engine, sign real JWTs and call the real app. No mocks.

## 3. Structure

| File | Contents |
|---|---|
| `tables.py` | Core tables of the `assessment` schema |
| `grading.py` | PURE: validate a selection, map option ids to indices, grade with `core.scoring`, band |
| `numeric.py` | PURE: parse a number (sympy, whitelist), convert units (pint), compare with the key |
| `schemas.py` | request and response models |
| `store.py` | the one place that reads and writes the run tables |
| `planning.py` | choose the questions of a diagnostic, a topic test, a root check; replacements for pulled questions |
| `service.py` | start, get, answer, skip, finish for all three kinds |
| `rootcheck.py` | the root-check glue around `misconception.walk` |
| `summary.py` | plain evidence-based wording of results |
| `nexttopic.py` | the topic after the last tested one, from the chapter overview order the web reads |
| `router.py` | `router` (prefix `/api/v1/assessment`), every route behind `require_consent` |
| migration `0009_assessment.py` | schema `assessment`: `runs`, `run_items`, RLS for the app role |

## 4. State (migration 0009)

Own Postgres schema `assessment` (the db tests pin the `public` table list). Both tables have row-level security
`student_id = app_student_id()` like the student tables in 0006, and grants to the app role.

`assessment.runs`: `id, student_id, kind (diagnostic|topic_test|root_check), chapter_id (concepts.chapter text or
null), concept_ids (jsonb array), status (in_progress|finished), summary (jsonb, stored at finish so a repeated
finish returns the same), started_at, finished_at`.

`assessment.run_items` (the ordered questions and the per-question answered flag): `run_id, student_id, position,
concept_id, question_id, attempt_id (chosen by the server at creation = the idempotency key for learner_model),
status (pending|answered|skipped), selected (jsonb), confidence, passed, band, note, answered_at`.
`UNIQUE (run_id, question_id)`; primary key `(run_id, position)`.

## 5. Design decisions

- **Server order.** Items are answered strictly in position order. An answer or skip for any other question is
  409 `not_next_question`. The run row is locked (`FOR UPDATE`) while an answer is processed, so two requests at
  once are serialised and nothing is graded twice.
- **Idempotent submit.** `attempt_id` is created when the run is built and never comes from the client. A retry of
  an answered question with the same selection returns the stored result (200, nothing is written again); a
  different selection is 409 `already_answered`.
- **Key access.** `db.grading.get_answer_key` is called in the submit path, and once more to build the numeric flag
  (only the unit is read out of it). Questions are read with
  `db.content` views (no key). A question without a key is never served.
- **What a response may hold.** Question payload: `id, concept_id, concept_name, kind ("mcq"|"msq"), stem,
  options [{id, text}], position, numeric`. `numeric` is `{unit: string|null}` when the answer key holds a number
  to check (the unit to expect, or null for a plain number) and `null` otherwise; never the value or the tolerance, so
  the screen shows the number and unit fields before the first submit. No purpose, no key, no belief, no number of right options. Answer response:
  `passed`, `band` (`passed` | `almost` | `not_yet`), `finished`, `progress`. Error messages for a bad selection
  say only what is wrong with the shape of the request, never anything about the key.
- **Grading.** MCQ needs exactly one option; MSQ any subset of the five (empty means "none of these"). Option ids
  map to indices by their order in the question. `core.scoring` does the maths. `core.scoring.AttemptResult` has
  no right-count and the band is a function of `passed` and `score` only.
- **Confidence** is required (`guessing | fairly_sure | certain`), stored with the attempt and passed to the belief
  recorder, where a wrong answer given with certainty weighs more.
- **Numeric answers.** When the key has `numeric_key` the request must carry `numeric: {value, unit}`. The value
  is parsed with sympy after a character whitelist (no names, no calls, no chained powers), the unit is converted
  to the key's unit with pint, compared with the key's relative tolerance. The question is passed only if the
  options pass and the number matches. A wrong number goes to `misconception.check_number_mistake`.
- **Beliefs.** After the attempt is recorded: every selected wrong option with a belief link goes to
  `record_wrong_option` (`is_confirmation` only for question C). When the answer passed, the beliefs of the
  wrong options that were not chosen go to `record_belief_pass`. Then `learner_model.refresh_concept` so a
  confirmed belief changes the state.
- **Events.** One event per answer through `events_audit.record_event`: `diagnostic_answered` for diagnostics,
  `question_answered` for tests and root checks, `details = {"source": "assessment", "kind", "purpose", "passed",
  "confidence", "run_id"}` (the revision component writes `source = "revision_review"`). A skipped diagnostic
  question writes `diagnostic_answered` with `skipped = true`.
- **Learner model.** Diagnostic answers: `apply_diagnostic` per answer (so a closed app loses nothing).
  Topic test answers: `record_attempt` per answer; at finish `apply_topic_test` per concept with all three
  answers (questions pulled since are left out, because `learner_model` only sees approved questions).
  Root-check answers: `record_attempt` with context `review` (evidence on the prerequisite, not a topic test).
- **Finish.** Allowed only when every item is answered or skipped (409 `run_not_complete`). Automatic after the
  last answer. A second finish returns the stored summary. Finishing never depends on passing: a finished topic
  test sets `next_topic_open = true` (PRD 2.5 "Moving on") and the weak concepts are `carried_forward` in
  `learner_model` (they come back as refreshers through `revision`).
- **Pulled questions.** Runs only use approved questions. Before a run is read or answered, every pending item
  whose question is no longer approved is replaced by the newest approved question of the same concept and purpose
  not already in the run; with none, the item is marked `skipped` with a note ("withdrawn after a report"). The
  payload lists the notes.
- **Diagnostic selection.** Key prerequisites = approved concepts outside the chapter that the chapter's concepts
  depend on, most depended-on first (then difficulty, then name). Fewer than 3: filled with the chapter's own
  easiest concepts. One approved question A per concept, at most 3 questions.
- **Topic test selection.** Per concept in order (difficulty, name): A, B, C, newest approved version of each.
  A concept missing an approved A, B or C is left out and listed in `skipped_concepts`.
- **Root check.** Starts only after two wrong attempts on the concept (409 `not_failed_twice`), or resumes an
  existing walk. One question (A when present, else any approved) per pending prerequisite. A prerequisite with no
  approved question is recorded as "no gap found" (it is never called a failure without evidence). After the
  items of a level are done the next pending prerequisites are added; when `misconception.walk` reports complete
  the run finishes and carries the chain and likely root.
- **Question settings.** The run payload has `question_frequency` from
  `identity_consent.preferences.effective_question_frequency` so the web decides when to show inline questions.
  There is no endpoint that accepts an inline answer: answers given while "off" do not exist. Topic tests stay
  available because they are required before the next topic.
- **Resume.** `GET .../{id}` returns the next unanswered item. `GET /assessment/runs/in-progress` lists the
  student's open runs.
- **Errors**: shared shape. 404 `run_not_found` (also for another student's run), 404 `concept_not_found`,
  409 `not_next_question`, `already_answered`, `run_finished`, `run_not_complete`, `not_failed_twice`,
  `no_questions_available`, 422 `invalid_selection`, `numeric_answer_required`.

## 6. Routes (`/api/v1/assessment`, Bearer token, consent required)

The same four run routes exist under `diagnostics`, `tests` and `root-checks`; a run of another kind is 404.

| Route | Body | Response |
|---|---|---|
| `POST /diagnostics` | `{chapter_id, subject?}` | 201 (200 if resumed) run |
| `POST /tests` | `{concept_ids: [uuid]}` or `{chapter_id, subject?}` | 201 (200 if resumed) run |
| `POST /root-checks` | `{concept_id}` | 201 (200 if resumed) run |
| `GET /{kind}/{id}` | | run |
| `POST /{kind}/{id}/answers` | `{question_id, selected: [option ids], confidence, response_ms?, numeric?: {value, unit?}}` | `{passed, band, finished, progress}` |
| `POST /diagnostics/{id}/skip` | `{question_id}` | `{finished, progress}` |
| `POST /{kind}/{id}/finish` | `{}` | run (with `summary`) |
| `GET /runs/in-progress` | | `{runs: [{id, kind, chapter_id, progress}]}` |

Run: `{id, kind, status, chapter_id, concepts: [{id, name}], progress: {done, total}, next_question: Question | null,
question_frequency, notes: [str], skipped_concepts: [{id, name, reason}], next_topic_open, summary, walk}`.
`summary` is a union told apart by `kind` (`topic_test`, `diagnostic`, `root_check`; the stored summary gets its `kind` when
the run is read) and `walk` is a `WalkView` (root checks only); both are typed models in OpenAPI.

Every summary also carries `kind`. Summary (topic test): `{kind, text, concepts: [{concept_id, name, passed, state, carried_forward, evidence_note, text}],
carried_forward: [{concept_id, name, text}], next_topic_open: true, next_topic: {concept_id, name} | null}`, where
`next_topic` is the next topic in the chapter's teaching order, else the first topic of the first chapter it leads to,
else null (computed when the run is read, from the last concept tested).
Summary (diagnostic): `{kind, text, provisional: true, concepts: [{concept_id, name, state, mastery, evidence_note}],
not_known: [{concept_id, name, text}]}`. Summary (root check): `{kind, text, complete, root, chain}`.

## 7. Boundaries

- Always: student id from the token only; every student query scoped with `scoped()` inside `student_session`;
  grade with `core`; key read only at submit.
- Ask first: new tables beyond `assessment.runs` and `assessment.run_items`.
- Never: an AI call; a response with a key, belief link or right-count; a route that accepts a student id;
  an inline-answer route; editing another component.

## 8. Tasks (each: RED test run recorded, GREEN, commit)

1. Migration 0009 and schema tests (RLS, grants, isolation).
2. Pure grading (exhaustive over all 32 MSQ combinations, threshold 0.6, Hypothesis).
3. Pure numeric check (sympy, pint).
4. Test harness, diagnostic: create, get next question, no key leak.
5. Diagnostic answers, skip, provisional result, events.
6. Topic test create, get, answers (grade, beliefs, confidence, events, idempotent), finish.
7. Resume, ordering, isolation between students.
8. Pulled questions.
9. Root checks.
10. Question settings and route inventory; no-leak sweep over every route and error.
11. Chain Rule loop at HTTP level; Hypothesis properties.
12. Review and simplify.

Status: all twelve tasks are done. Test files: `test_assessment_schema`, `test_diagnostic`, `test_topic_test`,
`test_resume_and_isolation`, `test_pulled_questions`, `test_root_check`, `test_typed_shapes` (union summary, walk, next topic), `test_routes_mounted_once`, `test_leakage_and_settings` (every route
and error checked on raw text; route inventory read from `/openapi.json`), `test_chain_rule_loop` (task 11, HTTP
level: diagnostic, failed Chain Rule test, finish, `GET /revision/refreshers`, `GET /diagnosis`); unit tests for
grading (all 32 MSQ combinations, Hypothesis) and numeric answers (Hypothesis on tolerance and unit conversion).
The score band is coarse on purpose: `almost` means some credit, `not_yet` means none; it never reveals a count.

## 9. Acceptance

All assessment tests and the full suite pass; MSQ grading exact over all 32 combinations; pass threshold exactly 0.6;
confidence stored and a certain wrong answer lifts belief confidence above a guessing one; no response before
submit contains key material; submit idempotent; resume works with a new app and engine; two students isolated;
a failed finished test opens the next topic and shows up as a refresher with the right reason and in the diagnosis.
