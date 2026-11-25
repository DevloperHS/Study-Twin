"""Routes of the assessment component. Mounted by app.py behind the consent gate."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/v1/assessment", tags=["assessment"])
