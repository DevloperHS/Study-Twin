"""Revision routes. The student id comes from the token; time comes from the server."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import Engine

from common.auth import get_engine
from db.session import student_session
from identity_consent.deps import require_consent
from revision.chapter import chapter_revision_set
from revision.due import due_today, why
from revision.refreshers import refreshers_for_topic
from revision.review import review_result
from revision.schemas import ChapterSet, DueList, RefresherList, ReviewBody, ReviewOutcome, Why

router = APIRouter(prefix="/api/v1", tags=["revision"])


def _now() -> datetime:
    return datetime.now(UTC)


def _topic(value: str) -> uuid.UUID | str:
    """A concept id, or else a chapter name."""
    try:
        return uuid.UUID(value)
    except ValueError:
        return value


@router.get("/revision/due", response_model=DueList)
def get_due(student_id: uuid.UUID = Depends(require_consent), engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return DueList(items=due_today(session, student_id, _now()))


@router.get("/revision/refreshers", response_model=RefresherList)
def get_refreshers(concept_id: str, session_id: uuid.UUID, student_id: uuid.UUID = Depends(require_consent),
                   engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return refreshers_for_topic(session, student_id, _topic(concept_id), session_id, _now())


@router.get("/revision/chapters/{chapter_id}", response_model=ChapterSet)
def get_chapter(chapter_id: str, subject: str | None = None, student_id: uuid.UUID = Depends(require_consent),
                engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return chapter_revision_set(session, student_id, chapter_id, subject)


@router.get("/revision/why/{item_id}", response_model=Why)
def get_why(item_id: uuid.UUID, student_id: uuid.UUID = Depends(require_consent),
            engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return why(session, student_id, item_id, _now())


@router.post("/revision/review", response_model=ReviewOutcome)
def post_review(body: ReviewBody, student_id: uuid.UUID = Depends(require_consent),
                engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return review_result(session, student_id, body.concept_id, body.correct, body.confidence, _now())
