"""Real signing, real FastAPI app, real Postgres. No bypass: a token is verified or refused."""

import time
import uuid

import jwt
import pytest
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient

from app import create_app
from common import auth
from db import config as dbconfig

SECRET = "test-secret-which-is-long-enough-for-hs256-use"


def token(sub: str, *, secret=SECRET, exp_in=3600, aud="authenticated") -> str:
    return jwt.encode({"sub": sub, "aud": aud, "exp": int(time.time()) + exp_in}, secret, algorithm="HS256")


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("SUPABASE_JWT_SECRET", SECRET)
    monkeypatch.setenv("APP_DATABASE_URL", dbconfig.app_url(dbconfig.test_owner_url()).render_as_string(hide_password=False))
    auth.get_engine.cache_clear()
    app = create_app()
    r = APIRouter()

    @r.get("/api/v1/whoami")
    def whoami(student_id: uuid.UUID = Depends(auth.current_student_id)):
        return {"student_id": str(student_id)}

    app.include_router(r)
    yield TestClient(app)
    auth.get_engine.cache_clear()


def hdr(t):
    return {"Authorization": f"Bearer {t}"}


def test_health_needs_no_token(client):
    assert client.get("/api/v1/health").json() == {"status": "ok"}


def test_missing_token_is_401_with_error_shape(client):
    r = client.get("/api/v1/whoami")
    assert r.status_code == 401 and r.json()["error"]["code"] == "missing_token"


@pytest.mark.parametrize("bad", [
    lambda: token("u", secret="another-secret-that-is-also-long-enough-xx"),
    lambda: token("u", exp_in=-10),
    lambda: token("u", aud="someone-else"),
    lambda: "not-a-jwt",
])
def test_bad_tokens_are_401(client, bad):
    r = client.get("/api/v1/whoami", headers=hdr(bad()))
    assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_token"


def test_valid_token_creates_then_reuses_student(client):
    sub = f"auth-{uuid.uuid4()}"
    a = client.get("/api/v1/whoami", headers=hdr(token(sub))).json()["student_id"]
    b = client.get("/api/v1/whoami", headers=hdr(token(sub))).json()["student_id"]
    c = client.get("/api/v1/whoami", headers=hdr(token(f"auth-{uuid.uuid4()}"))).json()["student_id"]
    assert a == b != c
    uuid.UUID(a)


def test_student_id_in_query_or_header_is_ignored(client):
    sub = f"auth-{uuid.uuid4()}"
    other = str(uuid.uuid4())
    r = client.get(f"/api/v1/whoami?student_id={other}", headers={**hdr(token(sub)), "X-Student-Id": other})
    assert r.json()["student_id"] != other
