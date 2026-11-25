"""Routes of the misconception component. Mounted by app.py.

The student id comes only from the token (through `require_consent`); nothing in a body, query or
path can change whose data is touched.
"""

import uuid

from fastapi import APIRouter, Depends
from sqlalchemy import Engine

from common.auth import get_engine
from common.errors import ApiError
from db.session import student_session
from identity_consent.deps import require_consent
from misconception import beliefs, walk
from misconception import diagnosis as diagnosis_mod
from misconception.schemas import BeliefItem, ChallengeIn, ChoiceIn, DiagnosisOut, WalkView

router = APIRouter(prefix="/api/v1", tags=["misconception"])


@router.get("/diagnosis", response_model=DiagnosisOut)
def get_diagnosis(chapter_id: str | None = None, student_id: uuid.UUID = Depends(require_consent),
                  engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return diagnosis_mod.diagnosis(session, student_id, chapter_id)


@router.post("/diagnosis/beliefs/{belief_id}/challenge", response_model=BeliefItem)
def challenge(belief_id: uuid.UUID, body: ChallengeIn, student_id: uuid.UUID = Depends(require_consent),
              engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return beliefs.challenge_belief(session, student_id, belief_id, body.reason)


@router.get("/diagnosis/root-cause/{concept_id}", response_model=WalkView)
def root_cause(concept_id: uuid.UUID, student_id: uuid.UUID = Depends(require_consent),
               engine: Engine = Depends(get_engine)):
    """Start the walk once the concept was failed twice, or resume the one already stored."""
    with student_session(engine, student_id) as session:
        existing = walk.get_walk(session, student_id, concept_id)
        if existing:
            return existing
        if not walk.concept_exists(session, concept_id):
            raise ApiError(404, "concept_not_found", "That concept does not exist.")
        if not walk.failed_twice(session, student_id, concept_id):
            raise ApiError(409, "not_failed_twice", "The prerequisite check starts after two wrong tries.")
        return walk.start_root_cause_walk(session, student_id, concept_id)


@router.post("/diagnosis/root-cause/{concept_id}/choose", response_model=WalkView)
def choose(concept_id: uuid.UUID, body: ChoiceIn, student_id: uuid.UUID = Depends(require_consent),
           engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return walk.choose_root_cause_action(session, student_id, concept_id, body.choice)
