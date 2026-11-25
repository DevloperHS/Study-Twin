"""Consent, subjects and preferences: reads and writes on the signed-in student's row."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from common.errors import ApiError
from db.models import Student
from db.scope import scoped
from db.session import student_session
from identity_consent.policy import POLICY_VERSION
from identity_consent.schemas import ConsentOut


def load_student(session: Session, student_id: uuid.UUID) -> Student:
    return session.scalars(scoped(select(Student), Student, student_id)).one()


def consent_record(student: Student) -> ConsentOut | None:
    """The student's consent, or None when it is missing, incomplete or for an older policy."""
    if not (student.ai_consent and student.consented_at and student.consent_version == POLICY_VERSION):
        return None
    return ConsentOut(policy_version=student.consent_version, accepted_at=student.consented_at,
                      ai_processing_acknowledged=True)


def get_consent(engine: Engine, student_id: uuid.UUID) -> ConsentOut | None:
    with student_session(engine, student_id) as session:
        return consent_record(load_student(session, student_id))


def record_consent(engine: Engine, student_id: uuid.UUID, policy_version: str,
                   ai_acknowledged: bool) -> ConsentOut:
    if policy_version != POLICY_VERSION:
        raise ApiError(409, "policy_version_mismatch", "The policy has changed. Please read the current one.")
    if not ai_acknowledged:
        raise ApiError(422, "ai_notice_not_acknowledged",
                       "You need to confirm you read how AI answers are made.")
    with student_session(engine, student_id) as session:
        student = load_student(session, student_id)
        existing = consent_record(student)
        if existing:
            return existing
        student.consent_version, student.ai_consent = POLICY_VERSION, True
        student.consented_at = datetime.now(UTC)
        record = consent_record(student)
        assert record is not None
        return record


def get_subjects(engine: Engine, student_id: uuid.UUID) -> list[str]:
    with student_session(engine, student_id) as session:
        return list(load_student(session, student_id).subjects)


def set_subjects(engine: Engine, student_id: uuid.UUID, subjects: list[str]) -> list[str]:
    with student_session(engine, student_id) as session:
        load_student(session, student_id).subjects = list(subjects)
    return subjects
