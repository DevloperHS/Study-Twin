"""Erasure (US-18): deleting a student removes their notes and the vectors stored with them.

The vector lives in the same row as the note, so there is no separate index to clean. The hook still
deletes explicitly, so erasure does not depend on the database cascade alone.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from db.models import SavedNote
from db.scope import scoped
from identity_consent.data_rights import register_erasure_hook


def erase_notes(session: Session, student_id: uuid.UUID) -> None:
    session.execute(scoped(SavedNote.__table__.delete(), SavedNote, student_id))


register_erasure_hook(erase_notes)
