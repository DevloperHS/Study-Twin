# Spec: search (and saved notes)

Owner paths: `apps/api/search/**`, `apps/api/tests/{unit,integration}/search/**`, this file.
Source: PRD 2.3, 2.8, 4.5, 4.7 (`saved_notes`), 4.9, 4.11, US-6, US-16, US-18; `00-overview.md`, `llm.md`, `db.md`, `identity_consent.md`, `events_audit.md`.

## 1. Objective

One box that finds what the student has already met: their saved notes, the approved concepts and lesson text, and their own past mistakes. Notes (US-6) are saved here too, because search needs their text and vectors.

Success means:

- A note saves in one call and is never lost because the AI is down, slow or limited.
- Search combines Postgres full-text and pgvector cosine similarity, applies filters, merges the lists with reciprocal rank fusion (RRF) and says where each result came from, in plain words.
- Without a query vector the answer is keyword-only and says so.
- Student A never sees student B's notes or mistakes. Concept and lesson results come from `approved` content only.
- Deleting a student removes their notes and vectors, and they disappear from search.
- No email or phone number is sent to the embedding model.

## 2. Commands

```
cd apps/api
uv run pytest tests -q -k search
```

Integration tests build a throwaway migrated database, connect as the app role, sign real JWTs and call the real app through `TestClient`. Tests marked `gemini` make a few real embedding calls (key read from the repo-root `.env`, never printed). Tests that must not use the network point a real `GeminiClient` at an unreachable local port.

## 3. Structure

```
apps/api/search/
  schemas.py     request and response models
  embedding.py   Embedder: privacy guard, limits, one batch embed call, never raises (None means "not embedded")
  deps.py        get_embedder (env-built; tests override it with a real, differently configured Embedder)
  labels.py      ago() and the plain "From your note in ..." source text
  notes.py       save, list, get, edit, delete (sync, one short transaction each)
  reindex.py     reindex_pending
  query.py       the hybrid search (full-text, vector, RRF)
  erasure.py     erasure hook for notes
  router.py      `router` (prefix /api/v1)
```

## 4. Routes (all under `/api/v1`, bearer token needed, consent gate added by the coordinator)

| Route | Body or query | Response |
|---|---|---|
| `POST /notes` | `{text, note?, kind, source_block_id?, concept_id?}` | 201 note |
| `GET /notes` | `?chapter_id=&concept_id=` | `{notes: [note]}` newest first, own only |
| `GET /notes/{id}` | | note, or 404 `not_found` |
| `PATCH /notes/{id}` | `{text?, note?}` at least one | note (re-embedded) |
| `DELETE /notes/{id}` | | 204 |
| `GET /search` | `?q=&subject=&chapter_id=&type=note\|explanation\|concept\|mistake&limit=` | search response |

Note: `{id, source_block_id, concept_id, chapter_id, kind, text, note, created_at, embedding_status, embedding_pending}`.
`embedding_status` is `ready`, `pending` (will be embedded later) or `skipped_private` (holds an email or phone number, kept for keyword search only). `embedding_pending` is `status == pending`.

Search: `{query, mode: "hybrid"|"keyword_only", notice: str|null, results: [{type, id, title, snippet, source, score, link: {concept_id, chapter_id, block_id, note_id, question_id}}]}`.
`type` of a result is `note`, `concept`, `explanation` (approved lesson text) or `mistake`. `source` example: "From your note in Differentiation, saved 3 days ago".

## 5. Design decisions

- **Never block on the AI.** Saving inserts the row first, then tries to embed in a separate short transaction. Failure leaves `embedding` NULL. No transaction is open during a network call. The embed client for requests uses one attempt and a short timeout (no long backoff in a request).
- **`embedding IS NULL` is the pending marker.** The table has no status column and no migration is allowed here, so pending is derived. Notes with personal data are `skipped_private` and `reindex_pending` skips them so they never fill its batch.
- **reindex_pending(engine, student_id, limit, embedder)** takes the engine (not an open session) so it holds no transaction across the AI call: read pending notes, embed them in ONE batch call, write the vectors. Search calls it first (small batch) so fresh notes become findable.
- **Privacy.** `Embedder` runs the llm privacy guard on every text. A text with an email or phone is not sent; the rest of the batch still is. The same guard applies to the search query (keyword-only then).
- **Limits.** One `LimitGate.acquire(kind="other")` per embed call (per-minute and global cap, not the explanation quota). `LimitReached` falls back like any failure.
- **Edit re-embeds.** A text edit sets `embedding = NULL` in the same statement (never a stale vector), then tries to embed again.
- **Search.** Lists: notes by full-text (`websearch_to_tsquery`, `ts_rank_cd`), notes by cosine similarity (only vectors above `MIN_SIMILARITY`), concept names (full-text or substring), approved lesson blocks (full-text), mistakes (the student's incorrect attempts by question stem and their misconception rows). Each list is ranked, RRF scores `sum(1 / (60 + rank))`, ties break on newer. Filters: `subject` and `chapter_id` go through the concept of the row; `type` picks lists. If the student has no embedded note, or the type excludes notes, the query is not embedded (saves quota) and the mode is `keyword_only` with no notice.
- **Mistakes are read-only and own-only**: `scoped()` plus row-level security. Only the question stem and the student's own text are shown, never an answer key.
- **Kind.** `saved_notes` has no `kind` column and no migration is allowed here, so the requested `kind` (explanation, formula, example, diagram) is validated and recorded in the `note_saved` event; the stored note reports a kind derived from its source block (`formula`, `diagram`, else `explanation`).
- **Erasure.** `erasure.erase_note_vectors(session, student_id)` is registered with `register_erasure_hook` when `search` is imported. It clears the student's vectors explicitly; the database cascade then deletes the note rows. It does not delete rows itself because identity_consent counts rows after the hooks run, and its audit entry and reply must stay true.
- **Events.** Saving a note records `note_saved` (details: the requested `kind` only) through `events_audit.record_event` in the same transaction as the insert. The note id is left out on purpose: a uuid whose last group is all digits is read as a phone number by the privacy guard, which rejects the event.

## 6. Boundaries

- Always: scope with `scoped()` inside `student_session`; student id from the token; plain words in `source`.
- Never: send a prompt, key or personal data to the log; show non-approved content; read answer keys; block a save on the AI.
- Ask first: a migration (a `kind` column and an embedding status column would make the two derived fields real).

## 7. Tasks (RED test first, one commit each)

1. Spec.
2. Pure helpers: `ago`, source labels.
3. Embedder: privacy guard, limits, failure to None (real unreachable client, real Gemini).
4. Notes CRUD with the `note_saved` event, isolation, 404s.
5. Embedding on save and edit; pending when the AI fails; `reindex_pending`.
6. Search: keyword over notes, filters, concepts and lessons (approved only).
7. Search: mistakes, isolation; hybrid with RRF (real embeddings); keyword-only fallback.
8. Erasure hook; delete through `/me`.
9. Review and simplify.

## 8. Public API for other components

```python
from search import router, reindex_pending, Embedder, get_embedder
# reindex_pending(engine, student_id, limit, embedder) -> int   (async)
```
The coordinator mounts `router` behind `require_consent`. Production dependency `get_embedder` builds `Embedder` from env (`GEMINI_API_KEY`, `GEMINI_MODEL_EMBED`) with `DbAiCallSink` and a `LimitGate(DbCounterStore)`.

## 9. Review notes (final)

- Reviewed for: student scoping (every student query goes through `scoped()` in `student_session`), approved-only concepts and lessons, no answer keys, no transaction open during an AI call, no text or key in logs (only the error class), size caps on notes and queries.
- Simplified: one `fuse`, one `Embedder`, shared Annotated dependencies, one candidate list per source.
- Known gaps: `saved_notes` has no `kind` or embedding-status column (see section 5); the stored kind is derived. Keyword search uses `websearch_to_tsquery` (all words must match; `or` and quotes work). `MIN_SIMILARITY` (0.5) was checked against real vectors in one hybrid test only. No `task_type` is sent with embeddings.
- Found in another component: the events details guard reads a uuid whose last group is 12 digits as a phone number (about 1 in 280 ids), so any event that puts a raw uuid in `details` can fail at random. search avoids it by not putting ids in details.
