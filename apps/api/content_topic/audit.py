"""The one thing content_topic needs from events_audit: a place to write an audit entry.

events_audit supplies the real implementation (a table write inside the same transaction) and registers it
with `configure_audit_sink`. Until then entries go to the log, so a staff change is never silent.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol

from sqlalchemy.orm import Session

log = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class AuditEntry:
    actor: str  # who did it: a reviewer name or "system:report"
    action: str  # e.g. "content.status_changed"
    target_type: str  # question | lesson_block | concept
    target_id: uuid.UUID
    before: str
    after: str
    at: datetime


class AuditSink(Protocol):
    def record(self, session: Session, entry: AuditEntry) -> None:
        """Write the entry using `session`, so it commits or rolls back with the change it describes."""
        ...


class LogAuditSink:
    def record(self, session: Session, entry: AuditEntry) -> None:
        log.info("audit %s by %s: %s %s %s -> %s", entry.action, entry.actor, entry.target_type, entry.target_id,
                 entry.before, entry.after)


_sink: AuditSink = LogAuditSink()


def configure_audit_sink(sink: AuditSink) -> None:
    global _sink
    _sink = sink


def get_audit_sink() -> AuditSink:
    return _sink


def now() -> datetime:
    return datetime.now(UTC)
