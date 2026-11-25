"""Routes of the learner_model component. Mounted by app.py.

Read-only. The student id comes from the token only. Attempts are written by the assessment
component calling `learner_model.service`, never by a public route.
"""

import uuid

from fastapi import APIRouter, Depends
from sqlalchemy import Engine

from common.auth import get_engine
from common.errors import ApiError
from db.session import student_session
from identity_consent.deps import require_consent
from learner_model import read
from learner_model.schemas import ConceptDetail, MapOut

router = APIRouter(prefix="/api/v1", tags=["learner_model"])


@router.get("/learner/map", response_model=MapOut)
def get_map(chapter_id: str | None = None, student_id: uuid.UUID = Depends(require_consent),
            engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return MapOut(chapter_id=chapter_id, concepts=read.learner_map(session, student_id, chapter_id))


@router.get("/learner/concepts/{concept_id}", response_model=ConceptDetail)
def get_concept(concept_id: uuid.UUID, student_id: uuid.UUID = Depends(require_consent),
                engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        detail = read.concept_detail(session, student_id, concept_id)
    if detail is None:
        raise ApiError(404, "concept_not_found", "That concept does not exist.")
    return detail
