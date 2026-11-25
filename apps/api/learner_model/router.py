"""Routes of the learner_model component. Mounted by app.py."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/v1", tags=["learner_model"])
