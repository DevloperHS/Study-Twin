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

`npm run doctor` checks all of this in order and prints the first thing that fails, with the fix
(`npm run doctor -- --signin` also tests that the API accepts a Supabase token). When something fails in the app,
the error box names it ("The API is not running", "Anonymous sign-in is off", "Wrong Supabase key",
"The API rejected the sign-in") and shows the failing request.

## Screens

| Route | Screen | API | Status |
|---|---|---|---|
| `/subjects` | Pick one subject | — (kept on the phone, sent after consent) | done |
| `/consent` | What is kept and why, "I agree" | `GET/POST /consent`, `PUT /subjects` | done |
| `/home` | Home: only the chapters of the open subject (the notes books) | — | done |
| `/study/[slug]` | Pick 15 / 25 / 45 minutes → the chapter's notes with a timer (server-kept) → when time is up or "Finish now", the session ends and the quiz opens | `POST /sessions`, `POST /sessions/{id}/end` | done |
| `/study/[slug]/quiz` | Chapter quiz, one NEET-style question at a time with a flat 2D figure, answer check, explanation, final score and tier-wise result. Questions are static data in `src/data/quiz/` (nothing is sent to the API) | **none** | done (engine; question banks are being filled) |
| `/settings` | Subject, question frequency, download my data, delete my data (with confirm) | `GET/PUT /subjects`, `GET/PUT /preferences`, `GET /me/export`, `DELETE /me` | done |
| `/learn` | Chapters of the subject | `GET /subjects/{slug}/chapters` | done |
| `/learn/chapter/[id]` | Chapter overview, topics, prerequisite map | `GET /chapters/{id}`, `GET /graph/{chapter_id}` | done |
| `/learn/concept/[id]` | Lesson reader: blocks with ids, KaTeX formulas, approved content only | `GET /concepts/{id}`, `GET /concepts/{id}/lesson` | done |
| ↳ tap to explain | Tap a word, formula, sentence or the whole idea → bottom sheet labelled "AI explanation" or "Reviewed by a person", source blocks, Simpler / Show steps / Give an example / Save as note. Tap only, never long-press. Offsets are sent as code points. | `POST /explain`, `POST /notes` | done |
| ↳ pencil mode | Pen button: circle or underline words. Sent as a `line` selection, first line only (a hint says so), at most 600 characters. The mark clears after the answer. | `POST /explain` | done |
| ↳ refreshers | At most 2 quick refreshers of weak earlier topics, during a study session | `GET /revision/refreshers` | done |
| ↳ report a problem | On every lesson (choose the block), explanation and diagnosis | `POST /reports` | done |
| ↳ learning signals | `lesson_block_opened` once per block seen, sent in batches | `POST /events` | done |
| `/notes` | Saved notes with their source, edit, delete (confirm); search with subject, chapter and type filters | `GET/POST/PATCH/DELETE /notes`, `GET /search` | done |
| `/revision` | Due today, "Why is this here?", check yourself | `GET /revision/due`, `GET /revision/why/{id}`, `POST /revision/review` | done |
| `/revision?chapter=[id]` | One chapter's revision set: weak topics, missed questions, repeating mistakes, notes | `GET /revision/chapters/{chapter}` | done |
| `/progress` | Where each topic stands: Not seen / Shaky / Understood / Solid. Diagnosis, "That's not what I think". No points, streaks or badges. | `GET /learner/map`, `GET /diagnosis`, `POST /diagnosis/beliefs/{id}/challenge` | done |
| `/progress/concept/[id]` | One topic's evidence, possible wrong ideas, prerequisite check (fix the earlier topic now or carry on) | `GET /learner/concepts/{id}`, `GET /diagnosis/root-cause/{id}`, `POST …/choose` | done |
| `/timer` | Study timer: goal, 15–60 minutes, pause, resume, end. "In-app focus aid only." | `POST /sessions`, `GET /sessions/current`, `POST /sessions/{id}/pause|resume|end` | done |
| `/subjects/[slug]`, `/reader/[slug]` | 3D notes books (printed-book look, corner page curl, ⋮ menu) | — | done |
| ↳ Lens in the notes | Hold a word and slide over text → a shutter explains it from that chapter's rule data only (definitions, formulas, common doubts, page links). No AI. | — (built into each book) | done |
| ↳ Ask a doubt in the Lens | The student types a question about the selection; Gemini answers live (streamed), grounded only in that chapter's text, labelled "AI explanation", with the page it came from. The key stays on the server. | `POST /api/lens` (Next.js server route in apps/web) | done |
| Diagnostic quiz | First quiz that places the student | **none** | blocked |
| Answer a question | Questions inside lessons (the "question frequency" setting) | **none** | blocked |
| Topic test | 3 questions per topic; the next topic waits for it (PRD §4) | **none** | blocked |

Home no longer links Revision, Progress, Notes and search, Study timer or Settings (by request); those screens still exist at their routes.

## Blocked: routes the API needs (for Harsh)

The `attempts` table and the question content exist, but no route serves questions or grades answers. Suggested routes:

- `GET /api/v1/diagnostic/{subject}` — the diagnostic questions, without answer keys.
- `GET /api/v1/concepts/{id}/questions?purpose=practice|topic_test` — questions for a topic, without answer keys.
- `POST /api/v1/attempts` — `{question_id, response, confidence, response_ms, hints_used, session_id}` → graded on the server: `{is_correct, score, feedback, learner state change}`.
- `GET /api/v1/concepts/{id}/topic-test` and `POST /api/v1/concepts/{id}/topic-test/resume` — the test state, so it resumes after the app closes.
- A way to tell whether the next topic is open (topic test done).
- For the chapter quiz after a study session (`/study/[slug]/quiz`): `GET /api/v1/chapters/{chapter}/quiz` (questions without answer keys) and grading through `POST /api/v1/attempts`. The Physics and Chemistry notes chapters also need questions in `content/` (only Maths → Differentiation has 3 draft questions).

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
- All content in the repo is still `draft`, so the real API shows no chapters until content is approved.

## Offline

- The app shell and every app route are cached by the service worker (`public/sw.js`). API calls and anything with an `Authorization` header are never cached.
- Opened lessons and saved notes are kept on the phone (`src/lib/offline.ts`, localStorage) and shown with "You're offline. Showing the copy saved on …".
- Explain, search, revision, progress, the timer, settings and tests say "Needs internet" when offline.
