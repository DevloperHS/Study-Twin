"""`require_consent`: the gate every other component's routes sit behind.

    @router.get("/api/v1/lessons")
    def lessons(student_id: uuid.UUID = Depends(require_consent)): ...
"""

import uuid

from fastapi import Depends
from sqlalchemy import Engine

from common.auth import current_student_id, get_engine
from common.errors import ApiError
from identity_consent.profile import get_consent


def require_consent(student_id: uuid.UUID = Depends(current_student_id),
                    engine: Engine = Depends(get_engine)) -> uuid.UUID:
    """The signed-in student's id, but only once they have accepted the current policy."""
    if get_consent(engine, student_id) is None:
        raise ApiError(403, "consent_required", "Please read and accept how your data is used first.")
    return student_id
