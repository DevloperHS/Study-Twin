"""Audit log for staff and sensitive actions (PRD 4.9). Append-only, no personal data.

`actor_ref` is an opaque id (an anonymous id or a staff handle). Never a name or an email.
The app role can insert but not read; staff read it with the owner role.
"""

from __future__ import annotations

import json
import re
from typing import Literal

from sqlalchemy import insert
from sqlalchemy.orm import Session

from events_audit import tables as t
from events_audit.events import Scalar, check_details
from llm.privacy import contains_personal_data

_ACTOR_REF = re.compile(r"[A-Za-z0-9_\-]{1,64}")
_ACTION = re.compile(r"[a-z0-9_.]{1,64}")
MAX_AUDIT_DETAILS_BYTES = 1024  # same as the table check


def audit(
    session: Session,
    *,
    actor_kind: Literal["student", "staff", "system"],
    actor_ref: str,
    action: str,
    target_type: str | None = None,
    target_id: str | None = None,
    details: dict[str, Scalar] | None = None,
) -> None:
    """Append one entry in the caller's transaction. Raises ValueError for a bad or personal entry."""
    if actor_kind not in ("student", "staff", "system"):
        raise ValueError("actor_kind is student, staff or system")
    if not _ACTOR_REF.fullmatch(actor_ref):
        raise ValueError("actor_ref must be an opaque id of letters, digits, _ and -")
    if not _ACTION.fullmatch(action):
        raise ValueError("action is lowercase letters, digits, _ and .")
    for label, value, limit in (("target_type", target_type, 40), ("target_id", target_id, 64)):
        if value is not None and (len(value) > limit or contains_personal_data(value)):
            raise ValueError(f"{label} is too long or holds personal data")
    details = check_details(details or {})
    if len(json.dumps(details, ensure_ascii=False).encode()) > MAX_AUDIT_DETAILS_BYTES:
        raise ValueError("details is too large for the audit log")
    # inline(): no RETURNING, because the app role may insert but not read the table
    session.execute(insert(t.audit_log).inline().values(
        actor_kind=actor_kind, actor_ref=actor_ref, action=action, target_type=target_type,
        target_id=target_id, details=details))
