# Study Twin web app: features

Every screen calls the real API (`apps/api`) through one typed client, `src/lib/api.ts`. The types come from
the API's OpenAPI schema (`src/lib/api-types.ts`). No screen uses demo or made-up data.

Status: **done** = built on a real API route and tested. **blocked** = the API has no route for it yet.
There are no **mock** screens.

Tested with Playwright on a phone screen of 390 × 780 (`e2e/app.spec.ts`). Each screen is checked for
console errors and sideways scroll. The tests use responses recorded from the real API
(`e2e/fixtures/api.json`, made by `e2e/record-fixtures.mjs`). With `E2E_API_TOKEN` set, they run against
a local API instead. All 10 pass in both modes.

## Sign-in

There is no sign-in screen. On first use the app starts an anonymous Supabase session
(`signInAnonymously`, project `ewxqfduojkefwbxperjo`), and every call sends that session's token.
This needs three things:

1. `NEXT_PUBLIC_SUPABASE_ANON_KEY` set in the root `.env` (see `.env.example`; `apps/web/next.config.ts` loads it). Without it, screens show "Not connected yet".
2. Anonymous sign-ins turned on in Supabase (Authentication → Providers).
3. The API's `SUPABASE_JWT_SECRET` set to the project's JWT secret.
4. The API running at `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). The app reaches it through its own `/api/v1` proxy, so there is no CORS step.

When something fails in the app,
the error box names it ("The API is not running", "Anonymous sign-in is off", "Wrong Supabase key",
"The API rejected the sign-in") and shows the failing request.

## Screens

| Route | Screen | API | Status |
|---|---|---|---|
| `/subjects` | Pick one subject | — (kept on the phone, sent after consent) | done |
| `/consent` | What is kept and why, "I agree" | `GET/POST /consent`, `PUT /subjects` | done |
| `/home` | Home: only the chapters of the open subject (the notes books) | — | done |
| `/study/[slug]` | Tap 15 min / 25 min / 1 hour (three round buttons) → the chapter's notes with a timer (server-kept) → when time is up or "Finish now", the session ends and the quiz opens | `POST /sessions`, `POST /sessions/{id}/end` | done |
| `/study/[slug]/quiz` | Chapter quiz, one NEET-style question at a time with a flat 2D figure, answer check, explanation, final score and tier-wise result. Questions are static data in `src/data/quiz/` (nothing is sent to the API): Electrostatics 50, Magnetism 60, Resultant of two forces 25, The Solid State 56, Three Dimensional Geometry 28, written from each chapter's notes only; at least one question in every 4 has a figure. `tests/quiz-answers.test.ts` recomputes every answer | **none** | done |
| `/settings` | Subject, question frequency, download my data, delete my data (with confirm) | `GET/PUT /subjects`, `GET/PUT /preferences`, `GET /me/export`, `DELETE /me` | done |
| `/learn` | Chapters of the subject | `GET /subjects/{slug}/chapters` | done |
| `/learn/chapter/[id]` | Chapter overview, topics, prerequisite map | `GET /chapters/{id}`, `GET /graph/{chapter_id}` | done |
| `/learn/concept/[id]` | Lesson reader: blocks with ids, KaTeX formulas, approved content only | `GET /concepts/{id}`, `GET /concepts/{id}/lesson` | done |
| ↳ tap to explain | Tap a word, formula, sentence or the whole idea → bottom sheet labelled "AI explanation" or "Reviewed by a person", source blocks, Simpler / Show steps / Give an example / Save to note / Mark as doubt (a doubt is the chosen line kept as an open doubt; both notes carry how the line was chosen, tap or pencil, and the running study session). Tap only, never long-press. Offsets are sent as code points. | `POST /explain`, `POST /notes` | done |
| ↳ pencil mode | Pen button: circle or underline words. Sent as a `line` selection, first line only (a hint says so), at most 600 characters. The mark clears after the answer. | `POST /explain` | done |
| ↳ refreshers | At most 2 quick refreshers of weak earlier topics, during a study session | `GET /revision/refreshers` | done |
| ↳ report a problem | On every lesson (choose the block), explanation and diagnosis | `POST /reports` | done |
| ↳ learning signals | `lesson_block_opened` once per block seen, sent in batches | `POST /events` | done |
| `/notes` | Saved notes with their source, edit, delete (confirm); filters All / Saved / Doubts / Questions; doubts and struggled questions can be marked solved and opened again; search with subject, chapter and type filters | `GET/POST/PATCH/DELETE /notes`, `GET /search` | done |
| `/timer/note/[session]` | "Your short note" after a study session: what you studied, saved explanations, open doubts, struggled questions (from topic tests and diagnostics, and from the chapter quiz: a question missed twice or answered in 2 minutes or more), weak concepts, what is due next. Export as Markdown (from the API) or PDF (built on the phone; each part stays whole on one page, an item is never cut). Add note lets the student write their own note or doubt into the session (`POST /notes`, source `manual`). Export Markdown / PDF are in the ⋮ menu. Edit opens Notes, Done goes home. Opens by itself when a study session ends (ended by the student or by the timer); "See your short note" on the timer screen brings it back. | `GET /sessions/{id}/short-note` (`?format=markdown`) | done |
| `/revision` | Due today, "Why is this here?", check yourself | `GET /revision/due`, `GET /revision/why/{id}`, `POST /revision/review` | done |
| `/revision?chapter=[id]` | One chapter's revision set: weak topics, missed questions, repeating mistakes, notes | `GET /revision/chapters/{chapter}` | done |
| `/progress` | Where each topic stands: Not seen / Shaky / Understood / Solid. Diagnosis, "That's not what I think". No points, streaks or badges. | `GET /learner/map`, `GET /diagnosis`, `POST /diagnosis/beliefs/{id}/challenge` | done |
| `/progress/concept/[id]` | One topic's evidence, possible wrong ideas, prerequisite check (fix the earlier topic now or carry on) | `GET /learner/concepts/{id}`, `GET /diagnosis/root-cause/{id}`, `POST …/choose` | done |
| `/timer` | Study timer: goal, 15–60 minutes, pause, resume, end. "In-app focus aid only." | `POST /sessions`, `GET /sessions/current`, `POST /sessions/{id}/pause|resume|end` | done |
| `/subjects/[slug]`, `/reader/[slug]` | 3D notes books (printed-book look, corner page curl, ⋮ menu) | — | done |
| ↳ Lens in the notes | Hold a word and slide over text → a shutter explains it from that chapter's rule data only (definitions, formulas, common doubts, page links). No AI. | — (built into each book) | done |
| ↳ Ask a doubt in the Lens | The student types a question about the selection; Gemini answers live (streamed), grounded only in that chapter's text, labelled "AI explanation", with the page it came from. The key stays on the server. | `POST /api/lens` (Next.js server route in apps/web) | done |
| `/learn/chapter/[id]/check` | "Check what you know": 3 quick questions before a chapter, each can be skipped. Ends with the API's first guess per topic (not a grade) and what it does not know yet. Reached from the chapter screen. | `POST /assessment/diagnostics`, `GET …/{run_id}`, `POST …/answers`, `…/skip`, `…/finish` | done |
| `/learn/concept/[id]/test` | Topic test: 3 questions, one at a time, with "How sure are you?". The API grades each answer (Passed / Almost / Not yet), updates where the topic stands, and returns the summary: what passed, what is carried forward, and the next topic (open whatever the result). Reached from the end of each lesson and from the topic's progress screen. | `POST /assessment/tests`, `GET …/{run_id}`, `POST …/answers`, `…/finish` | done |
| `/progress/concept/[id]/root-check` | Root check after two wrong tries: short questions on earlier topics, level by level. Ends with where the gap may start and the choice "fix it first" or "carry on". The "Checking earlier topics" card on `/progress/concept/[id]` offers it while earlier topics still need a check. | `POST /assessment/root-checks`, `GET …/{run_id}`, `POST …/answers`, `…/finish`, `GET/POST /diagnosis/root-cause/{id}` | done |
| `/learn/run/[kind]/[id]` | Carry on with an unfinished quiz (listed on Home under "Carry on") | `GET /assessment/runs/in-progress`, `GET …/{run_id}` | done |
| ↳ interactive blocks | Lesson blocks of kind `interactive` draw a widget (tangent explorer, chain rule, field viewer, 3D molecule, step animation, concept map). Params are checked against the widget schema first; the student's plan sets the start case, pace and steps ("Why this version?"). Static steps when the params do not fit, the widget cannot load or Reduce motion is on. Each widget is its own chunk, loaded near the screen. | `GET /visuals/blocks/{id}/plan`, `GET /visuals/blocks/{id}` (when the lesson has no widget data), `GET /visuals/concept-map`, `POST /events` (`widget_interacted`) | done |
| `/visuals` | Every widget with sample values, for reviewers. Not linked in the app. | — | done |
| Answer a question | Questions inside lessons (the "question frequency" setting) | **none** | blocked |

Home no longer links Revision, Progress, Notes and search, Study timer or Settings (by request); those screens still exist at their routes.
Under the notes chapters, Home lists the open subject's API chapters ("Lessons and tests", from `GET /subjects/{slug}/chapters`) and any unfinished quiz ("Carry on"). It shows nothing extra when the subject has none (today every subject except Maths) or the API cannot be reached.

All grading is done by the API. The app never holds answer keys and never makes up questions; a subject without approved questions shows "There are no questions for this yet."

## Blocked: routes the API needs (for Harsh)

The diagnostic, the topic test and the root check now use `/api/v1/assessment/*`. Still missing:

- Questions inside lessons (the "question frequency" setting): a route for one practice question at a block.
- For the chapter quiz after a study session (`/study/[slug]/quiz`): questions for the Physics and Chemistry notes chapters in `content/` (only Maths → Differentiation has questions), so this quiz can move from static data to the API.

Once these exist, "Report a problem" also goes on every question (`target_type: "question"` is already in `POST /reports`).

The notes Lens "Ask" box uses a Next.js server route (`apps/web/app/api/lens/route.ts`) for now: it checks the
Supabase sign-in, limits questions per student (in that server's memory), refuses email/phone, and sends Gemini
only the matching chapter text. Moving it into the API later (to reuse its consent, AI limits and logging):
`POST /api/v1/notes/explain` with `{book, block_id, selection, mode}`. The server
should load that book's rule data (the `<script id="rules">` block of `apps/web/public/notes/<book>.html`, or the same
JSON exported by `notes-src/build.mjs`), send Gemini only the selected block, its definition and formula entries as
context, and return `{text, label, source_block_ids}` like `/explain`. Until then the Lens answers from the rules alone.

## Notes on the API

- Content routes take the lowercase subject slug (`maths`). `PUT /subjects` takes the name (`Maths`).
- `GET /revision/chapters/{chapter}` takes the chapter's stored name (`differentiation`), not the chapter id that the content routes give. The app reads the name from `GET /learner/concepts/{id}` of the chapter's first topic. A `chapter` field in `GET /chapters/{id}` would make this simpler.
- `POST /reports` needs a `target_id` for every type except `other`.
- All content in the repo is still `draft` or `checks_passed`, so the real API shows no chapters until content is approved.
- The diagnostic takes the chapter's stored name (`differentiation`) and subject slug. The app reads them from `GET /learner/map` (the row of one of the chapter's topics), since `GET /chapters/{id}` has no slug.
- `src/lib/api-types.ts` is generated with `openapi-typescript@7` from the API's own schema: `cd apps/api && uv run python -c "import app, json; print(json.dumps(app.app.openapi()))" > openapi.json`, then `npx openapi-typescript@7 openapi.json -o ../web/src/lib/api-types.ts`.
- Found while checking against a real database: two migrations both declare `revision = "0009"` (`0009_answer_keys_definer.py`, `0009_assessment.py`), so `alembic upgrade head` stops with "Multiple head revisions". One stem in `content/maths/differentiation/questions.json` contains `\u0000 \u0000` (meant `\times`), which Postgres refuses on import.

## Offline

- The app shell and every app route are cached by the service worker (`public/sw.js`). API calls and anything with an `Authorization` header are never cached.
- Opened lessons and saved notes are kept on the phone (`src/lib/offline.ts`, localStorage) and shown with "You're offline. Showing the copy saved on …".
- Explain, search, revision, progress, the timer, settings and tests say "Needs internet" when offline. A quiz keeps the student's choice on screen until they are back online.
- An interactive block without internet draws the standard version (no plan); a widget whose code was never loaded shows the static steps.
