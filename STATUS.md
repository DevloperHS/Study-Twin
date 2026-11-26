# Status

Updated 26 November 2026. Source: docs/PRD-v7.md. Shared contracts: docs/specs/00-overview.md. Per-component specs are in docs/specs/.

| Component | Built | Tests (real database, real signed tokens, no mocks of our own code) |
|---|---|---|
| core (pure logic) | yes | 100 unit and property tests |
| db (schema, migrations, RLS) | yes | 73 integration tests |
| llm (Gemini client, cache, limits, privacy guard) | yes | unit tests; real Gemini tests run when a key and quota exist |
| identity_consent | yes | 68 |
| events_audit | yes | 125 |
| content_topic | yes | 77 |
| learner_model | yes | 82 |
| misconception | yes | 63 |
| revision | yes | 60 |
| assessment | yes | 113 |
| explain | yes | 45 passed, 10 need real Gemini quota and have never run to green |
| search | yes | real embedding calls included |
| content_build | yes, pipeline only | 103 |
| web (Next.js PWA) | yes, parts 1 and 2 | 65 unit, 215 browser tests at 360, 390 and 1280 px (agent run) |
| loop test (backend, over HTTP) | yes | in the assessment tests |
| loop test (browser) | yes | loop.spec.ts |

Last full backend run on `main`: 1058 passed, 13 skipped, 1 failed (a real Gemini call timed out at the provider).

## Not done

- **Content:** 1 of 12 Maths concepts generated, none approved. Physics, Chemistry and Biology chains not started.
- **Human spot check** of 20 questions and keys from each of 3 chapters (PRD 4.10).
- **Phone test** on a real iPhone and a real mid-range Android (PRD 4.10).
- **Cost check** of AI use per active student per week (PRD 4.10).
- **Real sign-in** needs a Supabase project (see BLOCKERS.md).
- **Deploy:** no `render.yaml` yet.

## Known gaps between the web app and the API

1. The question payload has no numeric flag or unit; the web learns it from a 422 after the first submit.
2. No inline single-question answer route; quick checks open the topic test.
3. Refreshers need a study session id; none show before a timer session exists.
4. Chapters are named by text on concepts, not by id (no chapters table).
5. `RunOut.summary` and `RunOut.walk` are untyped in OpenAPI.
6. The topic test summary has no id for the next topic.
7. Revision practice is self-reported.

See BLOCKERS.md for what needs the owner.
