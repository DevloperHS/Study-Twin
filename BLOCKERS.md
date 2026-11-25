# Blockers and things only the owner can do

- [ ] **Gemini API key.** Create a key in Google AI Studio (free tier, no billing). Put it in `.env` as `GEMINI_API_KEY`. Needed for real-call tests, content drafting, and explanations.
- [ ] **Supabase project.** Create a project. Put `SUPABASE_URL`, `SUPABASE_JWT_SECRET` and the web anon key in `.env`. Needed to run the app against real sign-in. Automated tests use their own signed tokens and a local Postgres.
- [ ] **Human review of content.** Every lesson, question and answer key must be approved by a person. See `docs/REVIEW-QUEUE.md`.
- [ ] **Render deploy.** Create the two services from `render.yaml` once it exists.
- [ ] **Docker Desktop** must be running for the local database.
