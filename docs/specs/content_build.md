# Spec: content_build (the chapter-building pipeline, PRD 4.2)

Owner paths: `content_build/**`, `content/maths/**` (generated), `apps/api/tests/{unit,integration}/content_build/**`,
`docs/specs/content_build.md`, `docs/REVIEW-QUEUE.md`.
Source: PRD 2.5, 2.13, 4.2, 4.10, 4.11; `docs/specs/content_topic.md` (the file format); `docs/specs/llm.md`.

## 1. Objective

Turn a chapter spec (concepts, difficulty, prerequisite edges, public references) into the four content files of
`content_topic`, at status `checks_passed`, using free-tier Gemini slowly and resumably. A person approves afterwards.

Success means:

- `uv run python -m content_topic.validate content/` reports 0 problems on the output.
- No file the pipeline writes has `approved` or an `approved_by`. The pipeline has no code path that sets them.
- Every number, equation and unit in a question key was re-computed by code. A key that disagrees is rejected.
- A second model solves every question without the key. Disagreement rewrites once, then drops the question.
- A run that hits the daily quota stops cleanly, writes `content_build/STATE.md`, and the next run continues where it left off.
- All text (lessons, questions, examples) is original wording. Sources are only references in the concept source list.

## 2. Commands

```
# from the repository root
uv run --directory apps/api python ../../content_build/run.py plan      # call budget, what is done, what remains
uv run --directory apps/api python ../../content_build/run.py build     # generate until done or quota is hit
uv run --directory apps/api python ../../content_build/run.py write     # rewrite content/ from checkpoints only (no calls)
# equivalent: PYTHONPATH=<repo root> uv run --directory apps/api python -m content_build <plan|build|write>
cd apps/api && uv run pytest tests -q -k content_build
cd apps/api && uv run python -m content_topic.validate content/
cd apps/api && uv run python -m content_topic.review_queue
```

`content_build/` sits at the repository root and is not in `apps/api/pyproject.toml`. `run.py` and the test `conftest.py`
put the repository root on `sys.path`. The key is read from the repo-root `.env` (searched upwards from the package) and
only ever lives in the `GeminiClient` settings: it is never printed, logged, cached or written.

## 3. Project structure

```
content_build/
  __init__.py  __main__.py  run.py
  env.py          find and read .env into a dict (never printed)
  spec.py         ChapterSpec / ConceptSpec models, graph checks, chain order
  chain_maths.py  the Differentiation -> Application of Derivatives specs and their reference lists
  checks.py       pure sympy / pint verification of claims, structural question checks
  drafts.py       Pydantic schemas for the model's JSON replies (flat, no dicts)
  prompts.py      prompt builders (one per step)
  blind.py        blind-check decision logic (pure)
  store.py        disk response cache, per-concept checkpoints, JSONL build log
  gateway.py      pacing, 429 back-off, quota exhaustion, response cache around LLMClient
  assemble.py     checkpoints -> content_topic models -> files, status guard
  pipeline.py     per-concept orchestration
  state.py        STATE.md writer
  cli.py          plan / build / write
  checkpoints/    one JSON per concept (committed: durable truth for resume)
  build-log.jsonl every decision (committed)
  STATE.md        what is done and what remains
  .cache/         model responses keyed by request hash (git-ignored)
```

## 4. The steps and the call plan

Per chapter: 1 call (overview, MAIN). Per concept, in prerequisite order:

| Step | Model tier | Calls |
|---|---|---|
| Lesson blocks (fundamentals first, then advanced) | MAIN `gemini-3.8-flash` | 1 |
| Questions A, B, C with answer keys, wrong-belief links, claims | MAIN | 1 |
| Code checks (sympy, pint, structure); failures go to one rewrite | MAIN | 0 or 1 |
| Blind check of the survivors (one call, all questions of the concept) | CHECK `gemini-4-hydrogen` | 1 |
| Disagreements: one rewrite, code checks again, blind check again | MAIN + CHECK | 0 to 2 |

Typical cost is 2 MAIN + 1 CHECK per concept; worst case 4 MAIN + 2 CHECK. Twelve concepts and two overviews are about
26 MAIN and 12 CHECK calls in the typical case. The free tier is about 20 requests a day per model and 5 a minute, so
the Maths chain takes two or three days of quota. The gateway paces calls (at least 13 s apart per model), waits and
retries on 429, and on a second 429 after a full-minute wait it treats the day as used up and stops.

## 5. Question rules enforced in code

- A: 4 options (`a`-`d`), exactly one correct. B and C: 5 options (`a`-`e`), one to four correct.
- Every wrong option has a named wrong belief; a correct option has none. Beliefs are named per concept.
- A, B, C scenarios differ: normalized text and a word-overlap test (overlap above 0.5 is rejected).
- Claims: each option whose text states an equation, number or unit gets a claim. A claim is true or false by
  computation. The option is correct if and only if its claim is true. A mismatch rejects the question.
- Claim kinds: `derivative`, `equal`, `value` (also with a derivative order), `critical_points`, `units`.
  Expressions are parsed by a whitelist parser (no attribute access, no unknown names). A `value` claim with no option
  gives the key's `numeric_key` (value, unit, tolerance).

## 6. Blind check decision logic

The checker sees scenario, prompt and options only, and returns the option ids it would select. Agreement means the
same set as the key. Per question: agree -> keep; disagree -> one rewrite (given the problem, not the checker's
answer), code checks again, blind check again; disagree again -> drop. A concept whose A, B or C is dropped cannot be
written (the validator needs all three) and is held back with the reason in `STATE.md`. Every decision is a line in
`build-log.jsonl`.

## 7. Output and statuses

`content/maths/<chapter>/{chapter,lessons,questions,answer_keys}.json`, format_version 1. Only concepts that finished
every step are written, with prerequisite edges to written concepts. Every item has status `checks_passed`,
`approved_by` null. `assemble.finish()` raises if any item is not `draft` or `checks_passed`. The review queue
(`docs/REVIEW-QUEUE.md`) comes from `content_topic.review_queue`.

## 8. Testing strategy

Real sympy, pint, files in temp dirs, the real validator on real written output. The model provider is the one external
thing: unit tests drive the pipeline with a scripted `LLMClient` that stands in for Gemini (not for our code); decision
logic tests use real recorded replies from the real run (`tests/fixtures/content_build/`). At most 5 tests call the real
API (`-m gemini`). Hypothesis: derivative claims about random polynomials are true for the computed derivative and false
for a perturbed one.

## 9. Boundaries

- Always: validate output, log every decision, stop on quota, read the key only through `env.py`.
- Never: write `approved`; print or store the key; copy source text; loop on 429; edit other components.
- Ask first: any change to `content_topic` models or `apps/api/pyproject.toml`.

## 11. Review notes (final)

- Independence rule: the check model's client falls back to `gemini-3.6-flash` when `gemini-4-hydrogen` returns 503.
  If the writer was also `gemini-3.6-flash` that answer is not independent, so the run stops and does not checkpoint
  the concept. Replies from a fallback model are never cached.
- `build --writer <model>` swaps the drafting model (used when `gemini-3.8-flash` had no quota left for the day).
- Lessons are checked for format only (block count, `$` balance). Their maths is not machine-verified; a person
  reviews it. Only question claims are re-computed.
- A concept whose A, B or C is dropped is held back (the validator needs all three) and not written.
- The first real run finished 1 concept; see `content_build/STATE.md` for the current position.

## 10. Tasks (test first, record the red run, then green, one commit each)

1. Spec, gitignore, package scaffold, env loader.
2. Chapter spec model and the Maths chain.
3. Claim checks (sympy, pint) and structural question checks.
4. Draft schemas and prompts.
5. Store: response cache, checkpoints, build log.
6. Gateway: pacing, 429, quota stop.
7. Blind-check decisions.
8. Assemble and status guard, validator integration.
9. Pipeline, STATE.md, CLI.
10. Real run, review queue, review and simplify.
