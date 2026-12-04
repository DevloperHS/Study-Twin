# Structure

```
apps/api/    FastAPI service: core, db, llm, common, identity_consent, content_topic, learner_model,
             misconception, revision, explain, search, behaviour, events_audit, tests
apps/web/    Next.js PWA: screens, select mode, service worker, short note and its PDF export
notes-src/   source and build script of the interactive notes books (built into apps/web/public/notes)
content/     chapter files (lessons, questions, answer keys, sources)
content_build/  chapter-building pipeline
tests/e2e/   Playwright tests on the real stack
docs/        PRD and per-component specs
.kiro/       specs and steering for Kiro
```

`apps/api/core` imports nothing else in the project. Each API package owns its routes, service and tests.
