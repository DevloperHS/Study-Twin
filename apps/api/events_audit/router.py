"""Routes under /api/v1: events, study timer, reports. The student id comes from the token only."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import Engine, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError

from common.auth import current_student_id, get_engine
from common.errors import ApiError
from db.session import student_session
from events_audit import tables as t
from events_audit import reports, timer
from events_audit.events import ClientEvent
from events_audit.store import list_events, record_events
from db import config as dbconfig
from llm.limits import utc_now

Clock = Callable[[], datetime]

CLIENT_TIME_PAST = timedelta(days=7)  # an offline phone may send late
CLIENT_TIME_FUTURE = timedelta(minutes=5)
FK_VIOLATION = "23503"


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EventBatch(Strict):
    idempotency_key: str = Field(min_length=8, max_length=100, pattern=r"^[A-Za-z0-9_.:\-]+$")
    events: list[ClientEvent] = Field(min_length=1, max_length=50)


class StartBody(Strict):
    goal: str | None = Field(None, max_length=200)
    planned_minutes: int = Field(timer.MAX_MINUTES, ge=1, le=timer.MAX_MINUTES)


class EndBody(Strict):
    outcome: Literal["completed", "interrupted"] = "completed"


class Empty(Strict):
    pass


class ReportBody(Strict):
    target_type: Literal[dbconfig.REPORT_TARGETS]  # type: ignore[valid-type]
    target_id: uuid.UUID | None = None
    message: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def _target_needed(self):
        if self.target_type != "other" and self.target_id is None:
            raise ValueError("target_id is required unless target_type is other")
        return self


class BatchResult(BaseModel):
    accepted: int
    duplicate: bool


def create_router(clock: Clock = utc_now) -> APIRouter:
    router = APIRouter(prefix="/api/v1")

    @router.post("/events", response_model=BatchResult)
    def post_events(
        body: EventBatch,
        student_id: uuid.UUID = Depends(current_student_id),
        engine: Engine = Depends(get_engine),
    ) -> BatchResult:
        now = clock()
        for e in body.events:
            if e.occurred_at and not now - CLIENT_TIME_PAST <= e.occurred_at <= now + CLIENT_TIME_FUTURE:
                raise ApiError(422, "invalid_time", "An event time is too old or in the future.")
        try:
            with student_session(engine, student_id) as s:
                claimed = s.execute(
                    pg_insert(t.event_batches)
                    .values(student_id=student_id, idempotency_key=body.idempotency_key, event_count=len(body.events))
                    .on_conflict_do_nothing()
                    .returning(t.event_batches.c.event_count)
                ).first()
                if claimed is None:  # this batch was already saved: a retry
                    count = s.execute(
                        select(t.event_batches.c.event_count).where(
                            t.event_batches.c.student_id == student_id,
                            t.event_batches.c.idempotency_key == body.idempotency_key,
                        )
                    ).scalar_one()
                    return BatchResult(accepted=count, duplicate=True)
                record_events(s, student_id, body.events)
        except IntegrityError as exc:
            if getattr(exc.orig, "sqlstate", None) != FK_VIOLATION:
                raise
            raise ApiError(422, "invalid_reference", "An event points at a session or concept that does not exist.") from None
        return BatchResult(accepted=len(body.events), duplicate=False)

    @router.get("/events")
    def get_events(
        limit: int = Query(100, ge=1, le=200),
        before_id: int | None = Query(None, ge=1),
        student_id: uuid.UUID = Depends(current_student_id),
        engine: Engine = Depends(get_engine),
    ) -> dict:
        with student_session(engine, student_id) as s:
            rows = list_events(s, student_id, limit=limit, before_id=before_id)
        return {"events": [
            {"id": r.id, "type": r.type, "occurred_at": r.occurred_at, "concept_id": r.concept_id,
             "session_id": r.session_id, "details": r.details} for r in rows]}

    # --- study timer: the server clock decides every number -----------------------------------

    @router.post("/sessions", status_code=201, response_model=timer.SessionView)
    def start_session(
        body: StartBody, student_id: uuid.UUID = Depends(current_student_id), engine: Engine = Depends(get_engine)
    ):
        with student_session(engine, student_id) as s:
            return timer.start(s, student_id, body.goal, body.planned_minutes, clock())

    @router.get("/sessions/current")
    def current_session(student_id: uuid.UUID = Depends(current_student_id), engine: Engine = Depends(get_engine)) -> dict:
        with student_session(engine, student_id) as s:
            view = timer.current(s, student_id, clock())
        return {"session": view}

    @router.get("/sessions/{session_id}", response_model=timer.SessionView)
    def get_session(
        session_id: uuid.UUID, student_id: uuid.UUID = Depends(current_student_id), engine: Engine = Depends(get_engine)
    ):
        with student_session(engine, student_id) as s:
            return timer.get(s, student_id, session_id, clock())

    @router.post("/sessions/{session_id}/pause", response_model=timer.SessionView)
    def pause_session(
        session_id: uuid.UUID, _: Empty | None = None, student_id: uuid.UUID = Depends(current_student_id),
        engine: Engine = Depends(get_engine),
    ):
        with student_session(engine, student_id) as s:
            return timer.pause(s, student_id, session_id, clock())

    @router.post("/sessions/{session_id}/resume", response_model=timer.SessionView)
    def resume_session(
        session_id: uuid.UUID, _: Empty | None = None, student_id: uuid.UUID = Depends(current_student_id),
        engine: Engine = Depends(get_engine),
    ):
        with student_session(engine, student_id) as s:
            return timer.resume(s, student_id, session_id, clock())

    @router.post("/sessions/{session_id}/end", response_model=timer.SessionView)
    def end_session(
        session_id: uuid.UUID, body: EndBody, student_id: uuid.UUID = Depends(current_student_id),
        engine: Engine = Depends(get_engine),
    ):
        with student_session(engine, student_id) as s:
            return timer.end(s, student_id, session_id, body.outcome, clock())

    # --- report a problem -----------------------------------------------------------------------

    @router.post("/reports", status_code=201, response_model=reports.ReportFiledOut)
    def post_report(
        body: ReportBody, student_id: uuid.UUID = Depends(current_student_id), engine: Engine = Depends(get_engine)
    ):
        with student_session(engine, student_id) as s:
            return reports.file_report(s, student_id, body.target_type, body.target_id, body.message, clock())

    @router.get("/reports")
    def get_reports(student_id: uuid.UUID = Depends(current_student_id), engine: Engine = Depends(get_engine)) -> dict:
        with student_session(engine, student_id) as s:
            return {"reports": reports.list_reports(s, student_id)}

    return router


router = create_router()
