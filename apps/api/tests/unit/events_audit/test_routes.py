from fastapi import FastAPI

from events_audit import router


def test_router_exposes_the_documented_routes_under_api_v1():
    app = FastAPI()
    app.include_router(router)
    routes = {(m.upper(), path) for path, methods in app.openapi()["paths"].items() for m in methods}
    assert routes == {
        ("POST", "/api/v1/events"), ("GET", "/api/v1/events"), ("POST", "/api/v1/sessions"),
        ("GET", "/api/v1/sessions/current"), ("GET", "/api/v1/sessions/{session_id}"),
        ("POST", "/api/v1/sessions/{session_id}/pause"), ("POST", "/api/v1/sessions/{session_id}/resume"),
        ("POST", "/api/v1/sessions/{session_id}/end"), ("POST", "/api/v1/reports"), ("GET", "/api/v1/reports"),
    }  # no PUT, PATCH or DELETE anywhere: events are append-only through the API
