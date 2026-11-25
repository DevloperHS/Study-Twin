# Spec: misconception (diagnosis glue around core)

Source: `docs/PRD-v7.md` 2.6, US-10, US-11, US-12, 4.5, 4.8, 4.10. Shared contracts: `docs/specs/00-overview.md`. Pure rules: `docs/specs/core.md` (`core.beliefs`, `core.root_cause`, `core.number_mistakes`). Code: `apps/api/misconception/`.

## 1. Objective

Turn wrong answers into evidence the student can see and argue with, and find the likely root of a concept the student keeps failing. Code decides everything here; the AI decides nothing. This component is only database glue around `core`: it persists status transitions, keeps the root-cause walk state, and reads it all back as a diagnosis.

Users: assessment (calls the recorders and serves the short root-cause checks), learner_model, revision (reads beliefs that keep coming back), the student (diagnosis screen).

Success means:

- One wrong answer is only a Hypothesis. Two different questions confirm it. The same question twice does not.
- A later pass resolves it. A wrong answer after that reopens it as a new Hypothesis.
- The student can say "I disagree"; the reason is stored and a person is flagged to review it.
- The root-cause walk never goes deeper than 3 levels, survives a restart, ends on cycles and missing prerequisites, and names the deepest failing prerequisite.
- Nothing is ever worded as a fact about the student: always "may" and "evidence".

## 2. Commands

```
cd apps/api && uv run pytest tests -q -k misconception
```

## 3. Structure

| File | Contents |
|---|---|
| `rules.py` | pure: confidence numbers and the wording of every diagnosis text |
| `store.py` | the one place that reads/writes `misconceptions` rows (locked upsert, evidence, confidence) |
| `beliefs.py` | `record_wrong_option`, `record_belief_pass`, `challenge_belief`, `check_number_mistake` |
| `walk.py` | root-cause walk: start, submit, choose, resume; state persistence |
| `diagnosis.py` | read model and the wording |
| `schemas.py` | response models |
| `router.py` | `router` (prefix `/api/v1`), behind `require_consent` |

## 4. Design decisions

- **Rows.** `misconceptions` holds both named wrong beliefs and number-mistake patterns. Unique per (student, concept, `belief_key`). Number patterns use `belief_key = "number:<kind>"` (`sign_error`, `power_of_ten`, `off_by_factor`); the diagnosis tells them apart by that prefix. `belief_key` is the key an answer key's `option_beliefs` points to.
- **Evidence** (JSONB list, oldest first): `{"kind":"wrong","question_id","confidence","is_confirmation","at"}`, `{"kind":"pass","question_id","at"}` (a pass that resolved the belief), `{"kind":"challenge","reason","at"}`. The current cycle is every wrong entry after the last pass. The status comes from `core.beliefs`, fed with that cycle's distinct question ids.
- **Evidence count** is the number of distinct questions in the current cycle (what confirmation counts), so the same question twice is shown but not double counted.
- **Confidence** (0..1) is `1 - product(1 - w)` over the cycle's distinct questions. `w` is 0.2 (guessing), 0.35 (fairly sure), 0.5 (certain), times 1.5 for a confirmation question. A wrong answer given with high certainty is stronger evidence (PRD 2.1). For a weak concept: `min(evidence_count, 5) / 5 * (1 - mastery)`.
- **Concurrency.** `INSERT ... ON CONFLICT DO NOTHING` then `SELECT ... FOR UPDATE` on the row, so two answers at once cannot lose an update.
- **Challenge** sets status `challenged`, stores the reason in the evidence list, and files a `reports` row (`target_type = diagnosis`, `target_id` = the row id, status `open`). That row is the flag a person reviews. Evidence keeps being collected but the status stays `challenged` until a person reviews it (core rule).
- **Root-cause walk state** lives in `students.preferences["root_cause_walks"][<concept_id>]` (JSONB). No existing table fits better and migrations are not allowed here. Updated under `SELECT ... FOR UPDATE` on the student row. A dedicated `root_cause_walks` table would be cleaner (see section 8).
  `{"walk_id", "concept_id", "results": {prereq_id: failed(bool)}, "choice": null|"fix_root_now"|"carry_on", "started_at"}`.
  `results` is the only walk input; `core.find_root_cause` recomputes root, chain, checked and pending from it and the prerequisite graph read from the DB (approved concepts, 3 levels) on every call, so a restart changes nothing.
- A walk is `complete` when `pending` is empty. The assessment component asks the short questions for `pending` concepts and reports each result with `submit_walk_result`.
- One walk per (student, concept). Starting again returns the existing walk (resume), also after it completed.
- "Failed twice": at least 2 incorrect `attempts` on questions of that concept. The router checks this before starting; `start_root_cause_walk` trusts its caller (assessment).
- **Wording** is built in `diagnosis.py` only, never by the AI. Every text contains "may" or "hypothesis" and says how much evidence it rests on.

## 5. Public API (other components import these)

```python
from misconception.beliefs import (record_wrong_option, record_belief_pass,
                                   challenge_belief, check_number_mistake)
from misconception.walk import (start_root_cause_walk, submit_walk_result, choose_root_cause_action,
                                get_walk, failed_twice)
from misconception.diagnosis import diagnosis
from misconception.router import router
```

All take an open `student_session` (RLS on) and the student id from the token.

- `record_wrong_option(session, student_id, belief_id, question_id, confidence, is_confirmation=False, *, belief_text=None, now=None) -> BeliefRow`
- `record_belief_pass(session, student_id, belief_id, question_id, *, now=None) -> BeliefRow | None` (None when there is nothing to resolve)
- `challenge_belief(session, student_id, belief_row_id, reason, *, now=None) -> BeliefRow`
- `check_number_mistake(session, student_id, question_id, answer, key, known_factors=(), confidence=Confidence.FAIRLY_SURE, *, now=None) -> list[NumberMistake]`
- `start_root_cause_walk(session, student_id, concept_id, *, now=None) -> WalkView`
- `submit_walk_result(session, student_id, walk_id, concept_id, passed) -> WalkView`
- `diagnosis(session, student_id, chapter_id: str | None) -> DiagnosisOut`

## 6. Routes (all JSON, all behind `require_consent`)

- `GET /api/v1/diagnosis?chapter_id=` returns `{"weak_concepts": [...], "wrong_beliefs": [...], "number_mistakes": [...]}`. Weak concept: `{concept_id, name, chapter, state, mastery, confidence, evidence_count, evidence: [{question_id, at, confidence}], text}`. Belief and number mistake: `{id, kind, concept_id, concept_name, belief, status, confidence, evidence_count, evidence: [{kind, question_id, confidence, at}], text, can_challenge}`.
- `POST /api/v1/diagnosis/beliefs/{id}/challenge` body `{"reason": "<1..1000 chars>"}` returns the belief item with status `challenged`. 404 for an id that is not the student's.
- `GET /api/v1/diagnosis/root-cause/{concept_id}` starts or resumes the walk and returns `{walk_id, concept_id, concept_name, complete, root: {concept_id, name}|null, chain: [{concept_id, name}] (starts at the failed concept, ends at the likely root), checked: [{concept_id, name}], pending: [{concept_id, name}], depth, choice, message}`. 404 unknown concept, 409 `not_failed_twice`.
- `POST /api/v1/diagnosis/root-cause/{concept_id}/choose` body `{"choice": "fix_root_now"|"carry_on"}` stores the choice and returns the walk. 404 no walk, 409 `walk_not_complete` or `no_root_found`.

## 7. Boundaries

- Always: scope every query with `scoped()` inside `student_session`; take the student id from the token; wording through `diagnosis.py`.
- Never: let the AI change a status or a walk; say "you have misconception X"; walk deeper than 3 levels; add a migration; edit another component.

## 8. Tasks (each: failing test, code, green, commit)

1. Test harness (conftest with throwaway migrated database, JWTs, seeded content) and `store.py` skeleton.
2. Pure rules (`rules.py`), then `record_wrong_option` and `record_belief_pass` (Hypothesis, confirm, same question twice, Resolved, reopen).
3. `challenge_belief` (status, reason, report row).
4. `check_number_mistake`.
5. Root-cause walk (start, submit, resume, cycles, missing prerequisites, 3 levels, deepest root).
6. Diagnosis read model and wording.
7. Router and HTTP tests (isolation with two students).
8. Hypothesis property test of the walk over random DAGs in the real database.
9. Review, simplify, final run.

## 9. Open points for the coordinator

- Walk state would be cleaner in its own table; it sits in `students.preferences` because migrations are out of scope here. identity_consent rewrites `preferences` as a whole but keeps unknown keys, so the walks survive.
- The `diagnosis_challenged` learning event belongs to events_audit; the challenge also leaves the `reports` row. Once events_audit exists, call it from `challenge_belief`.
- Answer keys hold only belief keys. A belief catalog (readable names) does not exist; names are derived from the key unless `belief_text` is passed.

## 10. Review decisions

- Unit tests cover only the pure rules; everything that touches state is tested against the real database and the real HTTP API.
- The restart test uses a second engine (new connection pool), which is what a restarted server has.
- The walk property test uses its own breadth-first oracle, not `core`, to say which concepts may be reached and which failing one is deepest.
- A finished walk is never restarted for the same concept; a later new failure streak would need a reset rule from learner_model (not decided here).
