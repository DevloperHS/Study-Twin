# Blockers and things only the owner can do

- [x] **Gemini API key.** Set in `.env` as `GEMINI_API_KEY` (free tier, no billing).
- [x] **Supabase project.** Created and in use for the database and sign-in. Put `SUPABASE_URL`, `SUPABASE_JWT_SECRET`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env`. Without it the web app shows "Sign-in is not set up yet". Automated tests sign their own tokens.
- [ ] **Human review of content.** Every lesson, question and answer key must be approved by a person: set `status` to `approved` and fill `approved_by` in the file, then re-import. See `docs/REVIEW-QUEUE.md`. Four Maths concepts are approved in the live database; the chapter files in the repo are still `checks_passed`, so a fresh import shows no lessons until approved.
- [ ] **Gemini free-tier quota.** About 20 requests a day per model, reset at midnight Pacific (about 13:30 IST). Eleven Maths concepts still need generating. Resume with `uv run --env-file ../../.env python ../../content_build/run.py build` from `apps/api`.
- [ ] **Lawyer review** of India's data-protection rules, the consent text, and the AI provider's terms for the intended users, before any public launch.
- [ ] **Real-phone test** on an iPhone and a mid-range Android (PRD 4.10).
- [x] **Render deploy.** The API and the web app run on Render (`render.yaml`); every push to `main` deploys both.
- [ ] **Docker Desktop** must be running for the local database. On Windows, port 54329 can fall inside a reserved range after a restart. Set `DB_PORT` (for example 54500) and update the database URLs in `.env` to match.
