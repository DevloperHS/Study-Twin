# Spec: core (pure learning logic)

Source: `docs/PRD-v7.md` sections 2.4, 2.5, 2.6, 2.7, 4.6, 4.8, 4.10. Shared contracts: `docs/specs/00-overview.md`.

## 1. Objective

`apps/api/core` holds every rule that decides a score, a mastery number, a concept state, a due date, a diagnosis or a refresher. It is plain Python with pure functions and frozen types. The AI never touches it. Other components import from it and never reimplement a rule.

Users: the assessment, learner_model, revision and misconception modules.

## 2. Boundaries

- Always: pure functions, no clock reads (callers pass `now`), no randomness, frozen Pydantic v2 models, inputs validated.
- Never: import from `db`, `llm`, `web`, FastAPI, SQLAlchemy or any sibling app module. Never expose how many MSQ options are right. Never raise on odd graph shapes (cycles, missing nodes).
- A test (`test_purity.py`) scans every file in `core/` and fails on a forbidden import.

## 3. Commands

```
cd apps/api && uv run pytest tests/unit/core -q
```

## 4. Structure

| File | Contents |
|---|---|
| `schemas.py` | Enums and frozen models shared with other components |
| `bkt.py` | Bayesian Knowledge Tracing |
| `scoring.py` | MCQ and MSQ scoring |
| `concept_state.py` | Not seen / Shaky / Understood / Solid rule |
| `forgetting.py` | Recall probability, stability, `is_due` |
| `number_mistakes.py` | Sign, power-of-ten, known-factor detector |
| `root_cause.py` | Prerequisite walk, max 3 levels |
| `refresher.py` | Pick at most 2 refreshers with a "Why this?" reason |
| `beliefs.py` | Wrong-belief status transitions |

## 5. Rules (decisions)

**BKT.** Four params in [0,1] with slip + guess < 1: `p_init, p_learn, p_slip, p_guess`. Update: tempered Bayes posterior then learning step. The likelihood ratio is raised to a confidence weight `w` (guessing-correct 0.5, fairly-sure 1.0, certain 1.0; guessing-wrong 0.6, fairly-sure 1.0, certain-wrong 1.5). Working in odds keeps mastery inside [0,1] for any input.

**Scoring.** MCQ: one decision, right = 1.0, else 0.0, pass when right. MSQ: 5 options, each is a decision, right +1, wrong -1, score = max(0, (right - wrong) / 5), pass when score >= 0.6 (integer test `right - wrong >= 3`). The result type carries `score` and `passed` only.

**Concept state.** No evidence -> Not seen. A confirmed, unresolved belief -> Shaky. mastery >= 0.8 and question C passed -> Understood. Understood plus a review pass at least 2 days after the C pass -> Solid. Anything else with evidence -> Shaky.

**Forgetting.** `p = 0.9 ** (elapsed / stability)` (recall is 0.9 when elapsed equals stability). Stability grows on correct reviews (more for easy concepts, more when the student was sure, more when recall had already dropped), and resets to the starting stability on failure. Due when `p < threshold` (default 0.7).

**Number mistakes.** Given `answer` and `key`: sign error (answer = -key), power of ten (ratio is 10^k, k != 0, covers unit slips such as 1000), off by a known factor (ratio equals a supplied factor or its inverse). Relative tolerance 1e-3. A correct answer yields none.

**Root cause.** Input is a plain mapping `concept -> prerequisites` and a mapping of test results `concept -> failed?`. Breadth-first from the failing concept, at most 3 levels, passed prerequisites are not walked further, a visited set stops cycles, unknown nodes have no prerequisites. Output: likely root (deepest failing prerequisite, first found on ties), the chain from the concept to it, every prerequisite checked, and `pending` (prerequisites still needing a test).

**Refreshers.** Candidates are prerequisites that are Shaky or due (never Not seen). Ranked Shaky first, then lowest mastery, then concept id. At most 2 returned, whatever the caller asks for. Reason text is built only from the evidence supplied.

**Beliefs.** One wrong answer -> Hypothesis. Wrong on a confirmation question, or wrong evidence from a second distinct question -> Confirmed. A later pass -> Resolved. Student disagreement -> Challenged (kept until a person reviews). A wrong answer after Resolved reopens it as a new Hypothesis. Only Confirmed blocks Understood.

Review decisions: stability is capped at 365 days; ratio overflow in the number-mistake detector returns no mistake; `concept_state` takes the C-pass time and review-pass times (not booleans) so the 2-day gap is computed in one place.

## 5b. Public API

- `core.schemas`: `ConceptState, Confidence, QuestionPurpose, BeliefStatus, BKTParams, DEFAULT_BKT, Evidence, AttemptResult, BeliefRecord, MemoryState, NumberMistake, NumberMistakeKind, RootCauseResult, PrerequisiteStatus, Refresher`
- `core.bkt`: `bkt_update(mastery, correct, params, confidence)`, `initial_mastery(params)`
- `core.scoring`: `score_mcq(selected, correct)`, `score_msq(selected, correct)`, `PASS_THRESHOLD`
- `core.concept_state`: `concept_state(mastery, evidence_count, c_passed_at, review_pass_times, beliefs)`
- `core.beliefs`: `record_wrong, record_pass, challenge, blocks_understanding`
- `core.forgetting`: `initial_memory, recall_probability, review, is_due, DUE_THRESHOLD`
- `core.number_mistakes`: `detect_number_mistakes(answer, key, known_factors)`
- `core.root_cause`: `find_root_cause(concept_id, prerequisites, failed)`
- `core.refresher`: `select_refreshers(prerequisites, max_count)`

## 6. Tasks (each: failing test, code, green, commit)

1. Schemas and package skeleton, purity test.
2. BKT.
3. MCQ and MSQ scoring.
4. Wrong-belief transitions.
5. Concept state rule.
6. Forgetting estimate.
7. Number-mistake detector.
8. Root-cause walk.
9. Refresher selector.
10. Property tests (Hypothesis) and the Chain Rule scenario.
11. Review and simplify pass.

## 7. Acceptance

All unit and property tests pass; property tests cover mastery in [0,1], MSQ score in [0,1] and monotone in correct decisions, Understood only under the 2.4 rule, refreshers <= 2, root walk depth <= 3 and termination on cyclic and missing graphs; the Chain Rule scenario passes.
