"""Routes of the identity_consent component. Mounted by app.py.

Every route takes the student id from the token only (`current_student_id`); nothing in a body,
query or header can change whose data is touched.
"""

import uuid

from fastapi import APIRouter, Depends
from sqlalchemy import Engine

from common.auth import current_student_id, get_engine
from identity_consent import policy, profile
from identity_consent.deps import require_consent
from identity_consent.schemas import ConsentIn, ConsentOut, ConsentStatusOut, PolicyOut, SubjectsBody

router = APIRouter(prefix="/api/v1", tags=["identity_consent"])


def _policy() -> PolicyOut:
    return PolicyOut(version=policy.POLICY_VERSION, data_kept=policy.DATA_KEPT,
                     ai_notice=policy.AI_NOTICE, rights_notice=policy.RIGHTS_NOTICE)


@router.get("/consent", response_model=ConsentStatusOut)
def get_consent(student_id: uuid.UUID = Depends(current_student_id), engine: Engine = Depends(get_engine)):
    record = profile.get_consent(engine, student_id)
    return ConsentStatusOut(policy=_policy(), consented=record is not None, consent=record)


@router.post("/consent", response_model=ConsentOut)
def post_consent(body: ConsentIn, student_id: uuid.UUID = Depends(current_student_id),
                 engine: Engine = Depends(get_engine)):
    return profile.record_consent(engine, student_id, body.policy_version, body.ai_processing_acknowledged)


@router.get("/subjects", response_model=SubjectsBody)
def get_subjects(student_id: uuid.UUID = Depends(require_consent), engine: Engine = Depends(get_engine)):
    return SubjectsBody(subjects=profile.get_subjects(engine, student_id))


@router.put("/subjects", response_model=SubjectsBody)
def put_subjects(body: SubjectsBody, student_id: uuid.UUID = Depends(require_consent),
                 engine: Engine = Depends(get_engine)):
    return SubjectsBody(subjects=profile.set_subjects(engine, student_id, body.subjects))
