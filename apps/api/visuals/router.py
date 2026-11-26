"""Routes of the visuals component, all under /api/v1 and all behind `require_consent`.

    GET /visuals/blocks/{block_id}        the approved interactive block (widget, params, caption, description, fallback)
    GET /visuals/blocks/{block_id}/plan   how it should play for this student: chosen by code from the learner model
    GET /visuals/concept-map              concepts, prerequisites and this student's state on each

The student id comes from the token only. Content is read as the app role: row-level security shows approved
rows only. Nothing here writes. Mount with `app.include_router(router)`.
"""

from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Engine

from common.auth import get_engine
from common.errors import ApiError
from content_topic.widgets import WIDGET_SCHEMA_DIR
from db.session import student_session
from identity_consent.deps import require_consent
from visuals import store
from visuals.schemas import ConceptMapOut, InteractiveBlockOut, PlanOut

router = APIRouter(prefix="/api/v1", tags=["visuals"])


def widget_schema_dir() -> Path:
    """Where the widget params schemas live. A dependency so a test can point at another real folder."""
    return WIDGET_SCHEMA_DIR


def _not_found(what: str) -> ApiError:
    return ApiError(404, "not_found", f"That {what} was not found.")


@router.get("/visuals/blocks/{block_id}", response_model=InteractiveBlockOut)
def get_block(block_id: uuid.UUID, student_id: uuid.UUID = Depends(require_consent),
              engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        found = store.load_block(session, block_id)
        if found is None:
            raise _not_found("block")
        row, data = found  # the row is only readable inside the session
        return InteractiveBlockOut(id=row.id, concept_id=row.concept_id, widget=data.widget, params=data.params,
                                   caption=data.caption, description=data.description,
                                   fallback=data.fallback.model_dump())


@router.get("/visuals/blocks/{block_id}/plan", response_model=PlanOut)
def get_plan(block_id: uuid.UUID, student_id: uuid.UUID = Depends(require_consent),
             engine: Engine = Depends(get_engine), schema_dir: Path = Depends(widget_schema_dir)):
    with student_session(engine, student_id) as session:
        found = store.load_block(session, block_id)
        if found is None:
            raise _not_found("block")
        return store.plan_for(session, student_id, *found, schema_dir)


@router.get("/visuals/concept-map", response_model=ConceptMapOut)
def get_concept_map(chapter_id: str | None = Query(None, min_length=1, max_length=120),
                    subject: str | None = Query(None, min_length=1, max_length=120),
                    student_id: uuid.UUID = Depends(require_consent), engine: Engine = Depends(get_engine)):
    if chapter_id is None and subject is None:
        raise ApiError(422, "missing_filter", "Give a chapter_id or a subject.")
    with student_session(engine, student_id) as session:
        out = store.concept_map(session, student_id, chapter_id, subject)
    if out is None:
        raise _not_found("chapter")
    return out
