"""Erasure (US-18): deleting a student removes their notes and the vectors stored with them.

The vector lives in the same row as the note, so there is no separate index to clean and the
database cascade removes both. The hook still clears the vectors explicitly, so the derived data goes
even if a future index or copy is kept elsewhere. It does not delete the note rows: identity_consent
counts rows after the hooks run for its audit entry and reply, and those counts must stay true.
"""

from __future__ import annotations

import uuid

from sqlalchemy import update
from sqlalchemy.orm import Session

from db.models import SavedNote
from db.scope import scoped
from identity_consent.data_rights import register_erasure_hook


def erase_note_vectors(session: Session, student_id: uuid.UUID) -> None:
    session.execute(scoped(update(SavedNote), SavedNote, student_id).values(embedding=None))


register_erasure_hook(erase_note_vectors)
