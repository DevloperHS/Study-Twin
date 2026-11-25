"""App factory. Routers are mounted here as components land."""

from fastapi import FastAPI

from common.errors import install_error_handlers


def create_app() -> FastAPI:
    app = FastAPI(title="Study Twin API", version="0.1.0")
    install_error_handlers(app)

    @app.get("/api/v1/health")
    def health() -> dict:
        return {"status": "ok"}

    return app


app = create_app()
