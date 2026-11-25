"""POST /api/v1/explain. The student id comes from the token. Consent is a dependency of the route itself."""

from __future__ import annotations

import uuid
from functools import lru_cache

from fastapi import APIRouter, Depends

from common.auth import get_engine
from explain.schemas import ExplainRequest, ExplainResponse
from explain.service import ExplainService, build_service
from identity_consent.deps import require_consent

router = APIRouter(prefix="/api/v1", tags=["explain"])


@lru_cache
def get_explain_service() -> ExplainService:
    return build_service(get_engine())


@router.post("/explain", response_model=ExplainResponse)
async def explain(
    body: ExplainRequest,
    student_id: uuid.UUID = Depends(require_consent),
    service: ExplainService = Depends(get_explain_service),
) -> ExplainResponse:
    return await service.explain(student_id, body)
