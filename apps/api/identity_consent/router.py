"""Routes of the identity_consent component. Mounted by app.py.

Every route takes the student id from the token only (`current_student_id`); nothing in a body,
query or header can change whose data is touched.
"""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Request
from sqlalchemy import Engine

from common.auth import _bearer, current_student_id, get_engine, verify_token
from identity_consent import auth_account, data_rights, policy, preferences, profile
from identity_consent.deps import require_consent
from identity_consent.schemas import (
    ConsentIn,
    ConsentOut,
    ConsentStatusOut,
    DeleteOut,
    PolicyOut,
    PreferencesIn,
    PreferencesOut,
    SubjectsBody,
)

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


@router.get("/preferences", response_model=PreferencesOut)
def get_preferences(student_id: uuid.UUID = Depends(require_consent), engine: Engine = Depends(get_engine)):
    return preferences.get_preferences(engine, student_id)


@router.put("/preferences", response_model=PreferencesOut)
def put_preferences(body: PreferencesIn, student_id: uuid.UUID = Depends(require_consent),
                    engine: Engine = Depends(get_engine)):
    return preferences.set_question_frequency(engine, student_id, body.question_frequency)


@router.get("/me/export")
def export_my_data(student_id: uuid.UUID = Depends(current_student_id), engine: Engine = Depends(get_engine)):
    return data_rights.export_student(engine, student_id)


@router.delete("/me", response_model=DeleteOut)
def delete_my_data(request: Request, student_id: uuid.UUID = Depends(current_student_id),
                   engine: Engine = Depends(get_engine)):
    rows = data_rights.delete_student_everywhere(engine, student_id)
    auth_account.delete_auth_user(verify_token(_bearer(request)))  # the Supabase account too, when configured
    return DeleteOut(deleted=True, deleted_at=datetime.now(UTC), rows_deleted=rows)
