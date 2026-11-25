"""Staff changes to a content item's status. Library functions: no route calls them, and they need the
owner session. Setting `approved` is refused here: approval is a person editing the content file."""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from content_topic.audit import AuditEntry, AuditSink, get_audit_sink, now
from db.models import Concept, LessonBlock, Question
from db.session import as_uuid

ITEM_MODELS = {"question": Question, "lesson_block": LessonBlock, "concept": Concept}
SETTABLE = ("draft", "checks_passed", "pulled")
PULLABLE_TARGETS = ("question", "lesson_block")  # PRD report targets that are content items


class ItemNotFound(LookupError):
    pass


def change_status(session: Session, item_type: str, row, status: str, actor: str,
                  audit: AuditSink | None = None) -> AuditEntry | None:
    """Set `row.status` and write the audit entry. Returns the entry, or None when nothing changed."""
    if row.status == status:
        return None
    entry = AuditEntry(actor, "content.status_changed", item_type, row.id, row.status, status, now())
    row.status = status
    session.flush()
    (audit or get_audit_sink()).record(session, entry)
    return entry


def set_item_status(owner_session: Session, item_type: str, item_id: uuid.UUID | str, status: str, actor: str,
                    audit: AuditSink | None = None) -> AuditEntry | None:
    """Move a question, lesson block or concept to draft, checks_passed or pulled.

    Runs inside the caller's transaction, so the change and its audit entry commit together.
    """
    if item_type not in ITEM_MODELS:
        raise ValueError(f"item_type must be one of {sorted(ITEM_MODELS)}")
    if status not in SETTABLE:
        raise ValueError(f"status must be one of {SETTABLE}: only a person approves, by editing the content file")
    if not actor.strip():
        raise ValueError("an actor is required")
    row = owner_session.get(ITEM_MODELS[item_type], as_uuid(item_id))
    if row is None:
        raise ItemNotFound(f"{item_type} {item_id} not found")
    return change_status(owner_session, item_type, row, status, actor.strip(), audit)


def pull_reported_target(owner_session: Session, target_type: str, target_id: uuid.UUID | str,
                         actor: str = "system:report", audit: AuditSink | None = None) -> str | None:
    """Pull the question or lesson block a student reported. Returns "pulled", or None for report targets that
    are not content items (explanation, diagnosis, other)."""
    if target_type not in PULLABLE_TARGETS:
        return None
    set_item_status(owner_session, target_type, target_id, "pulled", actor, audit)
    return "pulled"
