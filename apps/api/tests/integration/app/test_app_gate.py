"""The real, fully assembled app: nothing but consent works until consent is recorded."""

import pytest

GATED = [("get", "/subjects/Maths/chapters"), ("get", "/events"), ("get", "/sessions/current"), ("get", "/reports")]


@pytest.mark.parametrize("method,path", GATED)
def test_gated_routes_refuse_before_consent(student, method, path):
    r = getattr(student, method)(path)
    assert r.status_code == 403 and r.json()["error"]["code"] == "consent_required"


@pytest.mark.parametrize("method,path", GATED)
def test_gated_routes_open_after_consent(student, method, path):
    version = student.get("/consent").json()["policy"]["version"]
    assert student.post("/consent", {"policy_version": version, "ai_processing_acknowledged": True}).status_code in (200, 201)
    assert getattr(student, method)(path).status_code == 200


def test_consent_export_and_delete_work_without_consent(student):
    assert student.get("/consent").status_code == 200
    assert student.get("/me/export").status_code == 200
    assert student.delete("/me").status_code == 200


def test_health_is_public(client):
    assert client.get("/api/v1/health").json() == {"status": "ok"}
