"""App factory. Routers are mounted here as components land."""

import threading
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from sqlalchemy import text

from assessment.router import router as assessment_router
from behaviour.router import router as behaviour_router
from common.auth import get_engine
from common.errors import install_error_handlers
from content_topic.router import router as content_router
from events_audit.router import router as events_router
from explain.router import router as explain_router
from identity_consent.deps import require_consent
from identity_consent.router import router as identity_consent_router
from learner_model.router import router as learner_router
from misconception.router import router as misconception_router
from revision.router import router as revision_router
from search.router import router as search_router
from visuals.router import router as visuals_router


def _warm_database() -> None:
    """Open one database connection in the background at startup, so the first student does not wait for it."""
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:  # the API still starts; the first request retries and reports the real error
        pass


@asynccontextmanager
async def _lifespan(_: FastAPI):
    threading.Thread(target=_warm_database, daemon=True).start()
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="Study Twin API", version="0.1.0", lifespan=_lifespan)
    install_error_handlers(app)

    app.include_router(identity_consent_router)
    # Everything below needs consent first (PRD 2.11, US-1).
    gate = [Depends(require_consent)]
    app.include_router(content_router, dependencies=gate)
    app.include_router(events_router, dependencies=gate)
    app.include_router(misconception_router, dependencies=gate)
    app.include_router(learner_router, dependencies=gate)
    app.include_router(revision_router, dependencies=gate)
    app.include_router(explain_router, dependencies=gate)
    app.include_router(search_router, dependencies=gate)
    app.include_router(assessment_router, dependencies=gate)
    app.include_router(visuals_router, dependencies=gate)
    app.include_router(behaviour_router, dependencies=gate)

    @app.get("/api/v1/health")
    def health() -> dict:
        return {"status": "ok"}

    return app


app = create_app()
