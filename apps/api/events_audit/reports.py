"""Report a problem (PRD 2.11, US-19). We store the target type and id so content_topic can pull it.
Pulling is not done here."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from common.errors import ApiError
from db.models import Report
from db.scope import scoped
from events_audit.events import ReportFiled
from events_audit.store import record_event

MAX_REPORTS_PER_DAY = 20


class ReportFiledOut(BaseModel):
    id: uuid.UUID
    status: str
    target_type: str
    target_id: uuid.UUID | None
    created_at: datetime


class ReportOut(BaseModel):
    id: uuid.UUID
    target_type: str
    target_id: uuid.UUID | None
    message: str
    status: str
    outcome: str | None
    created_at: datetime
    resolved_at: datetime | None


def file_report(
    s: Session, student_id: uuid.UUID, target_type: str, target_id: uuid.UUID | None, message: str, now: datetime
) -> ReportFiledOut:
    recent = s.scalar(scoped(select(func.count()).select_from(Report).where(Report.created_at > now - timedelta(days=1)),
                             Report, student_id))
    if recent >= MAX_REPORTS_PER_DAY:
        raise ApiError(429, "too_many_reports", "You have sent many reports today. Please try again tomorrow.")
    row = Report(student_id=student_id, target_type=target_type, target_id=target_id, message=message, created_at=now)
    s.add(row)
    s.flush()
    record_event(s, student_id, ReportFiled(
        type="report_filed", occurred_at=now, details={"report_id": str(row.id), "target_type": target_type}))
    return ReportFiledOut(id=row.id, status=row.status, target_type=target_type, target_id=target_id, created_at=now)


def list_reports(s: Session, student_id: uuid.UUID, limit: int = 100) -> list[ReportOut]:
    rows = s.scalars(scoped(select(Report), Report, student_id).order_by(Report.created_at.desc(), Report.id).limit(limit))
    return [ReportOut.model_validate(r, from_attributes=True) for r in rows]
