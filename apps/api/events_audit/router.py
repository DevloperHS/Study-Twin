from fastapi import APIRouter


def create_router(clock=None) -> APIRouter:
    return APIRouter(prefix="/api/v1")


router = create_router()
