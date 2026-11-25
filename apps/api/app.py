"""App factory. Routers are mounted here as components land."""

from fastapi import FastAPI

from common.errors import install_error_handlers
from identity_consent.router import router as identity_consent_router


def create_app() -> FastAPI:
    app = FastAPI(title="Study Twin API", version="0.1.0")
    install_error_handlers(app)

    app.include_router(identity_consent_router)

    @app.get("/api/v1/health")
    def health() -> dict:
        return {"status": "ok"}

    return app


app = create_app()
