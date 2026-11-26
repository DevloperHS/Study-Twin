# Spec: events_audit

Owner paths: `apps/api/events_audit/**`, `apps/api/tests/{unit,integration}/events_audit/**`, this file.
Source: PRD 2.9, 2.11, 4.3, 4.5, 4.7 to 4.9, US-19; `docs/specs/00-overview.md`, `db.md`, `llm.md`.

## 1. Objective

The one place that writes the learner's history and the trust logs: append-only learning events, the
study timer, "report a problem", the AI call log, the counters behind the AI limits, and the audit
log. Every other component records events through this module's Python interface and never writes
`learning_events` itself.

Success means:

- An event is validated (type, shape, small `details`) before it is saved, and only ever INSERTed.
- A retried client batch never duplicates events.
- A student can only write and read their own events, sessions and reports. The id comes from the token.
- The timer works from server time only. Sessions never exceed 60 minutes. The timer stores signals
  (running time, interrupted or completed). It never infers attention (PRD 2.9).
- A report is stored with its target type and id so content_topic can pull the target.
- The AI call log and the audit log hold no personal data and no prompt text.
- AI limits (per student per day, per minute, global daily cap) survive restarts and are shared by every
  process, because the counters live in Postgres.

## 2. Commands

```
cd apps/api
uv run pytest tests -q -k events_audit
```

Integration tests build a throwaway database from the real migrations and connect as the app role
(row-level security applies), then drive the real FastAPI app with real signed JWTs.

## 3. Structure

```
apps/api/events_audit/
  events.py     typed event models, details cap, CLIENT_EVENT_TYPES
  store.py      record_event, record_events, list_events (INSERT and SELECT only)
  timer.py      pure timer math + session service (start, pause, resume, end, current)
  reports.py    file_report, list_reports
  ai_calls.py   DbAiCallSink (llm AICallSink)
  counters.py   DbCounterStore (llm CounterStore)
  audit.py      audit(...)
  tables.py     Core tables of the `events_audit` schema
  router.py     `router` (APIRouter, prefix /api/v1) and create_router(clock)
db/migrations/versions/0007_events_audit.py
```

## 4. Design decisions

- **Own schema.** Tables this component adds (`event_batches`, `session_clock`, `audit_log`,
  `limit_counters`) live in Postgres schema `events_audit`, so the db component's table list and model
  parity tests stay true. Student tables there have row-level security like the rest.
- **Client may send only client signals.** POST /events accepts `lesson_block_opened`, `text_selected`,
  `refresher_shown` and `widget_interacted` (PRD 2.15; details exactly `widget`, `block_id`, `action` in
  `changed_param|stepped|rotated|reset|finished`, `count` 1..100000; a signal only, it never changes a score or a
  state; added to the database type check by migration 0010). Evidence-bearing types (`question_answered`, `diagnostic_answered`,
  `session_*`, `report_filed`, `explain_requested`, `note_saved`, `diagnosis_challenged`) are written by
  the server component that owns the action, through `record_event`. A client can therefore not forge
  an answer. Unknown types are rejected (422).
- **details cap.** Flat object, at most 20 keys, key at most 40 chars, values are string (at most 200
  chars), number, bool or null, serialized at most 1024 bytes. Strings holding an email or phone number
  are refused (llm privacy guard). The database check allows 2048 bytes, we are stricter.
- **Idempotency.** A batch carries `idempotency_key`. The key row `(student_id, key)` is inserted in the
  same transaction as the events. A repeat finds the row and saves nothing, returning `duplicate: true`.
- **Timer.** `study_sessions.active_seconds` holds banked running time. `events_audit.session_clock`
  holds `running_since` while the timer runs. Pause banks `now - running_since` (server clock).
  Running time is capped at `planned_minutes * 60`; reaching it completes the session. Starting a new
  session while one is open marks the old one `interrupted`. Requests may not carry any time field
  (unknown fields are rejected).
- **Reports.** `target_type` in question, lesson_block, explanation, diagnosis, other; `target_id`
  required except for `other`; message 1 to 2000 chars; at most 20 per student per 24 hours. Filing also
  records a `report_filed` event (ids only, no message).
- **AI call sink.** Maps `AICallRecord` to `ai_calls`. Drops `anon_id`. A failure to log never breaks the
  student's request (it is logged without data).
- **Counters.** `limit_counters(key, count, expires_at)`, atomic upsert; expired keys read as zero.
  `LimitGate` check-then-add is serialized per gate; across processes a burst may overshoot a limit by
  the number of racing requests. This is accepted for a spend cap and noted for review.
- **Audit log.** `audit(session, actor_kind, actor_ref, action, ...)`; append-only by trigger; the app
  role may INSERT but not read; `details` follows the same cap and privacy guard; `actor_ref` is an opaque
  id (anonymous id or staff handle), not a name or email.

## 5. API (all under /api/v1, bearer token required)

| Route | Body | Response |
|---|---|---|
| POST /events | `{idempotency_key, events:[{type, concept_id?, session_id?, occurred_at?, details?}]}` 1..50 | 200 `{accepted, duplicate}` |
| GET /events?limit&before_id | | `{events:[{id,type,occurred_at,concept_id,session_id,details}]}` own only |
| POST /sessions | `{goal?, planned_minutes?:1..60}` | 201 session |
| GET /sessions/current | | `{session: session or null}` |
| GET /sessions/{id} | | session |
| POST /sessions/{id}/pause, /resume | `{}` | session |
| POST /sessions/{id}/end | `{outcome?: completed or interrupted}` | session |
| POST /reports | `{target_type, target_id?, message}` | 201 `{id,status,target_type,target_id,created_at}` |
| GET /reports | | `{reports:[...]}` own only |

Session: `{id, goal, planned_minutes, status, started_at, ended_at, active_seconds, remaining_seconds}`.
`active_seconds` is the time the timer was running. It says nothing about attention.

## 6. Interfaces for other components

```python
from events_audit import (record_event, record_events, list_events, StoredEvent, Event, event_adapter,
                          DbAiCallSink, DbCounterStore, audit, router, create_router)
from events_audit.events import SessionEnded, ReportFiled, QuestionAnswered   # one model per event type
```

`record_event(session, student_id, event) -> int` and `record_events(...) -> list[int]` take the caller's
open `student_session`, so the event commits with the caller's change. `student_id` must be a `uuid.UUID`
(a `TypeError` otherwise). `create_router(clock)` exists so tests can inject a clock; the app mounts `router`.
Migration: `db/migrations/versions/0007_events_audit.py` (revision 0007, after 0006). Mount with
`app.include_router(events_audit.router)` in `app.py`.

Wiring: `LimitGate(store=DbCounterStore(engine))`, `sink = DbAiCallSink(engine)`.

## 7. Boundaries

- Always: INSERT only into `learning_events`; student id from the token; ids validated as UUIDs.
- Never: UPDATE or DELETE events; accept time from the client for the timer; store prompts or personal
  data in `ai_calls` or `audit_log`.
- Not here: pulling a reported target (content_topic), export and delete (identity_consent).

## 8. Tasks (one commit each, RED test first)

1. Migration 0007 and schema tests.
2. Event models, details cap, property tests.
3. record_event / record_events / list_events, append-only through the DB.
4. POST/GET /events with idempotency and isolation.
5. Study timer.
6. Reports.
7. DbAiCallSink.
8. DbCounterStore with LimitGate.
9. audit().
10. Review and simplify (done: Annotated dependencies, shared `check_details`, LF endings).
