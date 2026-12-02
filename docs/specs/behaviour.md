# Spec: behaviour component (capture study behaviour, summarise it, tailor the chapter quiz)

Source: `docs/PRD-v7.md` 2.7, 2.8, 2.9, 4.3 and `docs/specs/00-overview.md`, `events_audit.md`, `learner_model.md`,
`visuals.md`, `identity_consent.md`.
Code (new): `apps/api/behaviour/`, `apps/web/src/behaviour/`, notes bridge in `notes-src/book/`.
Maths and states stay in `apps/api/core` and `learner_model`: this component never computes a mastery number.

**Status: DRAFT for the coordinator. Nothing in this file is built yet.**

## 1. Objective

Record how a student actually studies a chapter (what they opened, how long, what they touched, how they answered),
reduce it to a small per-chapter **behaviour profile**, and use that profile to choose which chapter-quiz questions
to serve and in what order.

Scope: the whole app, every chapter with a quiz bank (five today; no new chapter is part of this work). Nothing is built for one chapter
first.

Success means:

- Reading, interaction, quiz and session behaviour from the lessons, the notes books and the chapter quiz reaches
  `learning_events`, and only for a student who has given consent.
- A per-(student, chapter) profile can always be rebuilt from the events (same rule as `mastery_states`).
- The chapter quiz serves a subset and order chosen by the profile, and every choice carries a one-sentence reason
  in the "based on N" form.
- The chapter progress bar is computed from the profile (blocks or pages seen out of total).
- A student can see, export and erase everything captured about them.

Non-goals:

- The engine **recommends what to serve. It never changes a score, a mastery value or a state, and never labels a
  student** ("distracted", "weak", "lazy"). Same rule as `WidgetInteracted` and `events_audit.timer`.
- No inference of attention, emotion or ability from taps or timing.
- No raw typed text, no selected passage text, no coordinates, no device fingerprint in any event.
- Doubt-note drafts and PDF export are separate specs. They read this profile; they are not built here.

## 2. Commands

```
cd apps/api
uv run pytest tests -q -k behaviour
cd ../web
npm test -- behaviour
```

Integration tests use the same throwaway migrated Postgres harness as the other components. No mocks.

## 3. What exists today (inventory, checked in code)

| Source | Holds | Sent today |
|---|---|---|
| `learning_events` | `type`, `occurred_at`, `concept_id`, `session_id`, `details` JSONB (flat, at most 20 keys, 1 KB, no email or phone) | Only `lesson_block_opened` (LessonReader, at least half the block on screen, once per block) and `widget_interacted` (visuals reporter, batched `{action, count}`) |
| Event types in the schema but never sent | `text_selected`, `explain_requested`, `note_saved`, `question_answered`, `diagnostic_answered`, `session_started`, `session_ended`, `refresher_shown`, `diagnosis_challenged`, `report_filed` | No |
| `study_sessions` | planned minutes, server-timed `active_seconds`, completed or interrupted | Yes (StudyScreen, `POST /sessions`) |
| `attempts` / `mastery_states` / `misconceptions` | graded answers with confidence, BKT mastery, wrong beliefs | Yes, for diagnostic, topic test and root check only |
| `revision_plans` + `core.forgetting` | recall probability, due dates | Yes |
| `saved_notes` | notes linked to lesson blocks | Yes |
| Chapter quiz (`QuizScreen`, `src/data/quiz/*`) | fixed bank, fixed order | **Nothing sent. State is local `useState`.** |
| Notes books (`notes-src/book/engine.js`, served from `public/notes/*`) | static pages with sliders and 3D | **Nothing sent.** The slider only updates its own label. |

Gaps this spec closes: notes books emit nothing, the chapter quiz emits nothing, tap and slider behaviour in notes is
unrecorded, and there is no coverage or progress record.

## 4. Event taxonomy

Raw gestures are **collapsed on the device** into counts and durations per block, then sent in batches. Nothing
fires per pointer move or per slider tick. All events carry `concept_id` when the block has one and `session_id`
when a study session is running.

New types need one migration that rewrites the check list on `learning_events.type` (the list is written out in the
migration, as `0010` did). Existing types are reused wherever they fit.

| Area | Event (type) | `details` keys (all scalars) | Notes |
|---|---|---|---|
| Reading | `lesson_block_opened` (exists) | `block_id` | Lessons. Unchanged. |
| Reading | `page_viewed` (new) | `chapter_id`, `page`, `dwell_ms`, `max_scroll_pct` | Notes books. Sent when the page leaves view, one per visit. `dwell_ms` counts only time the tab is visible. |
| Reading | `page_left` is **not** an event | | Folded into `page_viewed`. |
| Interaction | `text_selected` (exists) | `block_id`, `length_bucket` | Bucket (`short`, `medium`, `long`), never the text. |
| Interaction | `explain_requested` (exists) | `block_id` | |
| Interaction | `note_saved` (exists) | `block_id` | |
| Interaction | `tap_summary` (new) | `chapter_id`, `page`, `taps`, `window_s` | Taps on the page collapsed over a window of at most 30 s. No coordinates. |
| Interaction | `pen_used` (new) | `chapter_id`, `page`, `strokes` | Count only. |
| Widgets | `widget_interacted` (exists) | `widget`, `block_id`, `action`, `count` | Notes sliders and 3D reuse it. Add widget ids for the books, for example `notes.slider` and `notes.rotate3d`. `changed_param` count is the number of distinct settled values, not ticks. |
| Widgets | `widget_explored` (new) | `widget`, `block_id`, `param`, `range_pct`, `settled_ms` | How much of a slider's range the student explored and how long they stayed on the last value. |
| Quiz | `question_answered` (exists) | `question_id`, `tier`, `correct`, `confidence`, `ms_to_answer`, `answer_changes` | Chapter quiz. `confidence` is the same three choices as graded runs. |
| Quiz | `question_skipped` (new) | `question_id`, `tier` | |
| Quiz | `quiz_finished` (new) | `chapter_id`, `served`, `correct`, `ms_total` | |
| Session | `session_started` / `session_ended` (exist) | as `timer.py` | Start emitting them from StudyScreen events as well as the sessions table. |
| Visibility | `app_backgrounded` (new) | `chapter_id`, `gap_s` | One event on return, only when the gap is over 20 s. |

**As built (capture layer, step 1):** the notes books send one event type, `notes_activity`, with
`details = {book, page, action, count}` and `action` one of `page_viewed` (seconds on screen, at most 1800),
`slider_moved`, `rotated`, `tapped`, `lens_opened`. It replaces the separate `page_viewed`, `tap_summary` and
`widget_explored` rows above for the notes books. Only `CLIENT_EVENT_TYPES` may come from the browser
(`lesson_block_opened`, `text_selected`, `refresher_shown`, `widget_interacted`, `notes_activity`); `question_answered`,
`session_started` and the other server-owned types must be written by the server component that owns the action, so
the quiz and session events in this table need server routes, not a client send.

**As built (capture layer, step 2, chapter quiz):** the browser cannot send quiz events (it could forge them), so it
sends one run to `POST /api/v1/behaviour/quiz-run` and the server writes `quiz_answered` (one per answer: `chapter_id`,
`question_id`, `tier`, `correct`, `answer_ms`, `review_ms`) and `quiz_finished` (`chapter_id`, `served`, `answered`,
`correct`, `total_ms`). These replace `question_answered`, `question_skipped` and `quiz_finished` in the table above,
because `question_answered` already belongs to the graded runs with a different `details` shape. The screen has no
confidence picker and no skip, and a pick locks the answer, so there are no answer changes to record. Confidence is
not asked: it is worked out later in the profile from `answer_ms` and `review_ms` against the student's own usual pace.
Time counts only while the tab is visible. A run is sent once, when the quiz ends or the student leaves part way. One run
is one idempotent batch of up to 501 events (migration `0013` widens `event_batches.event_count` from 50 to 1000;
`POST /events` keeps its limit of 50). `correct` is the phone's report, so it is a signal and never a score.

**As built (profile, step 3):** `behaviour/fold.py` is the pure fold and `GET /api/v1/behaviour/profile?chapter_id=` returns
it. The profile is folded from the student's events on every read, so there is no `behaviour_profiles` table, no migration
and nothing extra to erase or export; a table can be added later only if reads get slow. It holds, for one chapter, the
notes pages opened with seconds, taps, slider moves, rotations and explain opens per page, quiz counts and medians per
tier, and the latest answer per question id (so a client can join them to the question tags). Baselines, flags and the
quiz plan are the next steps. `behaviour/chapters.py` maps each chapter to its notes book and page count and is tested
against the real books.

**As built (baseline and flags, step 4):** `behaviour/rules.py` is pure. `build_baseline` takes the student's profiles for
their OTHER chapters and gives their median seconds per notes page and median ms per answer, each only once there are 5 pages
or 15 answers to base it on. `compute_flags` returns `unseen_pages`, `skimmed`, `lingered`, `guess_prone` and
`fast_and_wrong`, each with the numbers behind it and a `basis` of `own` (compared with the baseline) or `floor` (a fixed
starting value of 20 s a page and 6 s an answer, used until there is a baseline). `GET /api/v1/behaviour/flags?chapter_id=`
returns the baseline and flags. `skipped_interactives` and `due_for_review` are not built: the first needs to know which
notes pages hold a widget, the second comes from the revision component.

**As built (quiz plan, step 5):** the plan is built in the web app, not on the server, because the question bank and its tags
live there. `src/behaviour/quiz-plan.ts` (pure) takes the chapter bank, the student's profile and the flags and returns the
questions in order with a reason each and a one-line summary. Questions from notes pages the student opened come first;
at most 3 from pages not opened (one per page) come last, and more only to reach 10 questions. Inside a tier, a question
answered wrong and fast last time, then wrong last time, then on a page lingered on, then new ones, then ones answered right
last time; tier order and the figure spread are kept. With no profile, no page opened, an error or a slow server (8 s) the
fixed bank is served exactly as before. The first question shows the summary and each question its reason, in numbers.
Mastery is not used or changed. `skipped_interactives`, `due_for_review` and a start tier from mastery are not built.

**As built (progress bar, step 6):** `GET /api/v1/behaviour/coverage` returns, for every chapter in one call, the notes pages
opened, the pages in the book, a whole percent and the notes seconds (`coverage_of` in `fold.py`, pure). It takes no chapter
id (the spec had one) so the home screen needs a single request. The home chapter list draws a thin bar and the text
"3 of 6 pages opened" on each chapter that has been started, and nothing on one that has not or when the request fails.

**As built (Your Learning Style, step 7):** Settings, under Your data, links to `/settings/learning-style` (named "Your Learning Style",
not "What we record"). It shows, from `GET /behaviour/profile` for each chapter, what was recorded as counts and times: notes pages
opened, time on the notes, taps, turns of a figure, slider moves, explain opens, quiz answers and how many were right, and the usual
seconds a page and an answer with how many each rests on. It shows no flags, labels or types of learner, says the quiz only uses
it to put opened pages first and never changes the score, and says what is never recorded. Export and erase stay on Settings.
`DELETE /behaviour` (clear behaviour data only) is not built: `learning_events` is append-only, so it needs its own migration.

**As built (taps and quick reading in the quiz, step 8):** a page with 5 or more taps now counts as lingered on (`LINGER_TAPS` in
`rules.py`, a starting value to tune with real data), the same as a long stay or two explain opens, and the flag carries
`threshold_taps`. In `quiz-plan.ts` the order inside a tier is now: missed fast last time, missed earlier, on a lingered page,
on a quickly read page, new, answered right before. A page counts as quickly read only when the reading flag is on (three or
more pages opened, median time under half the student's usual) and that page took under half their usual time. The reasons
state the numbers ("You tapped 6 times on page 3", "Page 2 was open for 6 s"); none names a trait. Slider moves and figure turns
are still shown on Your Learning Style only and do not change the quiz.

Rules for every event: the schema is closed (`extra="forbid"`), `details` passes `check_details`, numbers are whole
or finite, strings are enum values or content ids, and the idempotency key is required on the batch.

## 5. Structure

```
apps/api/behaviour/
  fold.py        PURE: events (oldest first) + chapter block list -> BehaviourProfile
  rules.py       PURE: profile + baseline + questions -> Flags, QuizPlan (with reasons)
  schemas.py     BehaviourProfile, Flags, QuizPlan, QuizPlanItem, CoverageOut
  store.py       read events by student/chapter, upsert behaviour_profiles
  service.py     refresh_profile, rebuild_profiles_from_events, quiz_plan
  router.py      `router` (prefix /api/v1)
  erasure.py     register_erasure_hook: clears behaviour_profiles
apps/api/tests/unit/behaviour/   apps/api/tests/integration/behaviour/
apps/web/src/behaviour/
  collector.ts   consent-gated queue, batching, idempotency keys, offline retry (reuses api.events)
  dwell.ts       visibility-aware dwell timer
  taps.ts        tap counter collapsed over a window
  quiz-timing.ts per-question timing and answer-change counting
notes-src/book/engine.js   posts window messages ({kind:"behaviour", ...}); the host page forwards to collector.ts
```

## 6. Data model

One new table, rebuilt from events and safe to drop:

`behaviour_profiles(student_id, chapter_id, profile JSONB, built_from_event_id BIGINT, updated_at)`, unique per
(student, chapter), row-level security like the other student tables, `scoped()` on every query.

### BehaviourProfile (JSON)

| Field | Meaning |
|---|---|
| `blocks_total`, `blocks_seen` | Lesson blocks and notes pages in the chapter, and how many the student opened. **Progress bar = seen / total.** |
| `seen_ids` | Block or page ids opened (ids only). |
| `active_seconds` | Sum of visible dwell plus server session time, never more than the sessions table allows. |
| `per_block` | For each block: `dwell_ms`, `taps`, `widget_actions` by action, `explain_requests`, `selections`, `notes`. |
| `quiz` | Counts by tier: served, correct, skipped; median `ms_to_answer` per tier; `guessing_share`; `answer_changes`. |
| `sessions` | Number, completed share, median length, days since last. |
| `baseline` | The student's own medians (dwell per block, taps per page, ms per answer) over their last 5 chapters or sessions. Absent until there is enough data (see 8). |
| `evidence` | Event counts the profile rests on, always returned. |

### Flags (pure, from the profile)

Each flag is a boolean with the numbers behind it. Thresholds compare the student with **their own baseline** when
one exists, and with fixed floors only when it does not.

| Flag | Condition (summary) |
|---|---|
| `unseen_blocks` | Blocks not opened. Lists their ids. |
| `skimmed` | Many blocks seen but dwell per block well below baseline. |
| `lingered` | A block with dwell, taps, resets or explain requests well above baseline. Lists the block ids. |
| `skipped_interactives` | A block with a widget and zero widget actions. |
| `guess_prone` | `guessing_share` high with low accuracy. |
| `fast_and_wrong` | `ms_to_answer` below baseline on wrong answers in a tier. |
| `due_for_review` | From `core.forgetting`, passed in, not computed here. |

Flags are hints. No flag is shown to the student as a verdict (see 9).

## 7. Quiz tailoring (`rules.py`, pure)

`quiz_plan(profile, flags, questions, mastery, beliefs, due) -> QuizPlan`

Inputs are plain data. `questions` are the chapter bank with the new `concept_id` and `block_id` tags (see 10).
`mastery`, `beliefs` and `due` come from `learner_model`, `misconception` and `revision` through their public
functions. This component does not read their tables.

Rules, applied in this order. Every output item carries `reason` (under 200 characters, evidence form).

1. **Coverage.** Serve questions only for concepts or blocks the student has seen. Put a short, separate
   "not covered yet" set last, at most 3 questions, and only for blocks listed in `unseen_blocks`.
2. **Start tier.** Start at Normal when there is little evidence (fewer than 3 answers in the chapter, or
   `blocks_seen` under half). Start at Harder when the chapter's concepts are Understood or Solid and the student is
   not `guess_prone`. Start at Very hard only when they are Solid with high evidence.
3. **Weight.** Move questions for `lingered` blocks and for concepts with a `confirmed` wrong belief earlier inside
   their tier. Add a second question on a `confirmed` belief if the bank has one.
4. **Repeat.** Put a question for a `due_for_review` concept near the start.
5. **Skipped interactives.** After a student who skipped a widget misses its question, the reason points them back
   to the widget. It never blocks the question.
6. **Fixed floors.** At least 10 questions served when the bank has them, never more than the bank, never fewer than
   one per seen concept. Figure spread (`withFiguresSpread`) is applied last inside each tier.
7. **Determinism.** Same profile and bank give the same plan. No randomness. Ties break by bank order.
8. **Fallback.** No consent, no profile, or not enough data: serve the fixed bank order, exactly as today.

The chapter quiz then sends its answers through the existing `question_answered` event and, where the bank question
maps to an approved concept question, through `learner_model` so mastery stays the single source of truth for
ability. Behaviour never writes to it.

## 8. Routes (`/api/v1`, Bearer token and consent required)

| Route | Body or query | Returns |
|---|---|---|
| `POST /events` (exists) | batch of new and existing types | `BatchResult` |
| `GET /behaviour/coverage?chapter_id=` | | `{blocks_total, blocks_seen, active_seconds, percent}` (the progress bar) |
| `GET /behaviour/profile?chapter_id=` | | profile and flags, with the evidence counts |
| `GET /behaviour/quiz-plan?chapter_id=` | | `QuizPlan` (ordered `question_id`s, tier, reason) |
| `DELETE /behaviour?chapter_id=` | optional chapter | clears the student's profiles and events of the behaviour types |

`GET /me/export` (identity_consent) includes the behaviour events and profiles. `DELETE /me` erases them through the
erasure hook.

"Enough data" for a baseline: at least 3 chapter sessions or 30 events of the type in question. Below that the
fixed floors apply.

## 9. Design decisions

- **Capture broadly, store narrowly.** Capture everything in section 4, but only as counts, durations and ids.
  Anything that could identify content the student typed or read, or where they tapped, is never sent.
- **Collapse on the device.** The collector batches and the notes bridge reports settled values. One event is one
  meaningful thing, so `POST /events` stays small and the 1 KB `details` limit holds.
- **Consent first.** `collector.ts` sends nothing until consent is known and true. The server checks again
  (`require_consent`). Events created before consent was withdrawn are erased with it.
- **Rebuildable.** The profile is a pure fold over events, so `rebuild_profiles_from_events` and incremental refresh
  are the same function (same rule as `learner_model`). A damaged table is restored by rebuild.
- **Own baseline.** Fast or slow is judged against the student's own history. Fixed floors exist only for the first
  sessions.
- **Evidence wording.** Reasons and any student-facing text state counts: "You opened 9 of 14 pages, so this quiz
  covers those 9." They never say "you skimmed", "you are weak" or "you were distracted". The flag names above are
  internal.
- **No score from behaviour.** Behaviour may reorder and select questions. It does not change `mastery_states`,
  `concept_state` or any belief.
- **Time comes from the server where it matters.** Session time stays server-timed. Dwell is client-measured and
  treated as a signal, capped per page (for example 15 minutes) and ignored when the tab is hidden.
- **Idempotency.** Every batch carries a key. A resent batch changes nothing.
- **Order.** Events are folded in `(occurred_at, id)` order.

## 10. Required changes outside this component

- **Quiz banks (whole app):** add `concept_id` and `block_id` (or page) to every question in every bank under
  `src/data/quiz/*`: electrostatics, magnetism, newtons-laws-of-motion, solid-state and three-dimensional-geometry.
  `tests/quiz-banks.test.ts` fails if any question in any
  registered bank lacks a tag, so no chapter can ship untagged. A chapter with no bank yet uses the fixed order
  (rule 8) only until its bank exists.
- **QuizScreen:** take its list from `GET /behaviour/quiz-plan` when available, send `question_answered`,
  `question_skipped` and `quiz_finished`, and fall back to `quizBank(slug)` offline.
- **Notes books:** `engine.js` posts the messages in section 5. The host page owns consent and sending.
- **LessonReader and StudyScreen:** emit the existing but unused event types listed in section 3.
- **Migration:** one migration for the new event types and `behaviour_profiles` (with row-level security).
  `learner_model` forbids migrations for its own work, so this needs the coordinator's sign-off, as `0010` had.
- **Settings page:** a "What we record" screen with the export and erase buttons.

## 11. Boundaries

- Always: scope every student query with `scoped()`, run inside `student_session`, check consent on the server, keep
  `fold.py` and `rules.py` pure (no database, no clock, no randomness), write a reason for every plan item.
- Ask first: adding an event type or a `details` key, changing a threshold, adding a column to an existing table.
- Never: write `mastery_states`, `misconceptions` or `attempts`, send raw text or coordinates, accept a student id from
  a body or query, show a flag name to the student, call an LLM from this component.

## 12. Tasks (each: failing test first, then code, then commit)

1. Spec (this file) and coordinator review of sections 4, 6 and 10.
2. Migration: new event types, `behaviour_profiles`, row-level security, erasure hook.
3. `collector.ts`, `dwell.ts`, `taps.ts` with consent gating, batching and offline retry (unit tests).
4. Emit the unused existing events from LessonReader, StudyScreen and the notes bridge.
5. Notes books bridge in `engine.js`: `page_viewed`, `tap_summary`, `widget_interacted`, `widget_explored`.
6. `fold.py` pure fold and its property tests (rebuild equals incremental, order independence of batches).
7. `GET /behaviour/coverage` and the chapter progress bar in the web app.
8. Chapter quiz emits `question_answered`, `question_skipped`, `quiz_finished`, with timing and answer changes.
9. `rules.py` flags and baseline, with unit tests for every flag and for the fixed floors.
10. `quiz_plan` and `GET /behaviour/quiz-plan`, with fallback to the fixed order.
11. Quiz tags for all banks in one task: the five existing banks, plus the test that every
    question in every registered bank carries `concept_id` and `block_id`.
12. Settings "What we record", export and erase, and an erasure integration test.
13. Review, simplify, privacy review of every `details` key.

## 13. Acceptance

All tests pass; no event holds raw text, coordinates or personal data; nothing is sent before consent and
everything is removed on `DELETE /me`; rebuilding profiles from events equals the incremental result; a resent batch
changes nothing; two real students never see each other's profiles or plans; the same profile and bank always give the
same plan; with no consent or too little data the quiz serves the fixed order; the plan never serves a question for an
unseen concept outside the "not covered yet" set; no student-facing text contains a verdict about the student; and a
student who only skims all pages is still offered every concept they opened.

## 14. Open points for the coordinator

1. Is the notes-book bridge (window messages from a static page) acceptable, or should the books be rebuilt as React
   routes first?
2. The dwell cap and the `app_backgrounded` gap (15 minutes, 20 seconds) are placeholders to tune with real data.
3. How long behaviour events are kept (suggest 12 months, then only the profile).
4. Whether the profile may be shown to the student, and in what words, beyond the progress bar.
5. Whether the quiz-plan route should also accept a `minutes` budget so a 15-minute session gets a shorter quiz.

## 15. Review result (task 13)

Reviewed the whole `feat/behaviour-capture` branch: every key that is stored, the code on both sides, and abuse and
privacy checks on the real Supabase database through the real app (two throwaway students, erased afterwards).

### What is stored

| Event (written by) | Key | Holds | Limits |
|---|---|---|---|
| `notes_activity` (browser, via `POST /events`) | `book` | the notes file name | `[a-z0-9._-]`, 80 characters |
| | `page` | notes page number | whole number 1 to 999 |
| | `action` | `page_viewed`, `slider_moved`, `rotated`, `tapped` or `lens_opened` | one of five |
| | `count` | seconds on the page (`page_viewed`) or how many times | 1 to 1800 for time, 1 to 100000 otherwise |
| `quiz_answered` (server, from `POST /behaviour/quiz-run`) | `chapter_id`, `question_id` | content ids | `[a-z0-9-]`, 80 characters; `chapter_id` must be a real chapter |
| | `tier` | `normal`, `harder` or `very-hard` | one of three |
| | `correct` | whether the phone checked the answer as right | true or false only |
| | `answer_ms`, `review_ms` | time to answer, time on the explanation (tab visible) | whole number, 0 to 30 minutes |
| `quiz_finished` (server) | `chapter_id`, `served`, `answered`, `correct`, `total_ms` | ids and counts | `served` 1 to 500; `total_ms` up to 4 hours |
| `event_batches` | `idempotency_key`, `event_count` | a random key and a count | key 8 to 100 characters |

Never stored: text the student typed or selected, where they tapped (no coordinates), names, email, phone numbers
(`check_details` rejects them), device details, or a confidence rating. The new events have no `concept_id` or
`session_id`. Every row is removed by `DELETE /me` and listed by `GET /me/export`.

### Checked on real Supabase (74 checks, all pass after the fixes below)

- Before consent, every behaviour route and `POST /events` answer 403; with no token they answer 401 or 403.
- 22 kinds of bad notes event are refused (text or float or bool in a number field, out of range page or count,
  unknown action, extra key such as `text` or `x` and `y`, bad `book`, event too old or in the future, a `student_id`
  in the body, a session that does not exist).
- The browser cannot send `quiz_answered`, `quiz_finished`, `session_*`, `question_answered`, `diagnostic_answered`,
  `explain_requested`, `note_saved` or `report_filed`.
- 17 kinds of bad quiz run are refused (extra keys, 501 answers, negative or huge times, bad tier or ids, duplicate
  questions, finished without every answer, a chapter that does not exist, numbers or booleans sent as text).
- The stored rows hold exactly the keys in the table above and nothing else.
- Row-level security, with the app role: student B sees only B's events and none of A's idempotency keys, cannot
  write an event into A's history, and cannot edit or delete events (append-only). The same key from two students is
  two separate batches.
- Erase removes the events, the idempotency keys and the student row; the export lists the events and batches.

### Found and fixed

1. `quiz-run` accepted a well formed chapter id that does not exist (stored as junk); it now answers 422.
2. `quiz-run` coerced text into numbers and booleans (`"correct": "yes"` became true); the request models are now strict.
3. `useQuizPlan` left its timeout running after the plan arrived or the screen closed; it is now cleared.
4. Found by testing a randomly chosen second chapter (Chemistry, Solid State): the quiz waited only 3.5 s for the profile and
   flags, but each call takes 2 to 3 s on the real database, so on a slower moment the tailored quiz silently became the
   fixed one. Flags and coverage now read all of a student's events in one query instead of five (about 2.8 s to 2.1 s, with
   identical results) and the quiz waits up to 8 s.

### Open, not fixed (need a decision)

1. No volume limit: `POST /events` and `quiz-run` have no per-student rate or daily cap (`quiz-run` takes up to 501
   events a call). A signed-in student could fill storage. Suggest a daily cap per student.
2. No retention: events are kept until the student erases them (open point 3 suggests 12 months).
3. `correct` and the timings come from the phone, so a student can fake their own data. It only changes their own
   quiz order and never a score or a mastery value.
4. `notes_activity` counts other than time may go up to 100000 and `book` accepts any well formed name (ignored by
   the profile). Harmless, but could be tightened.
5. The consent screen still says "how sure you were"; no confidence is asked, so the line is wrong. Rewording needs a
   policy version bump and a fresh consent.
6. `DELETE /me` removes the app data; the student's anonymous Supabase sign-in account is not removed by it.
7. Each profile, flags or coverage request reads every event of the student (one query). Fine now, and worth an aggregate
   query if a student's history grows large.
8. Every behaviour request still takes about 2 s on the real database, mostly the sign-in and consent lookups before the
   query itself. Worth a look if the quiz should open faster.

### Not verified

The local integration tests in `tests/integration/behaviour` (they need a local Postgres and delete databases, so they
are not run against Supabase). Magnetism, Newton's Laws and 3D Geometry were not opened as a student in the app (Solid State was,
by a random draw); they use the same code and pass the automated tests. The abuse and privacy checks were also run on
randomly chosen chapters (3D Geometry, Newton's Laws) and passed.
