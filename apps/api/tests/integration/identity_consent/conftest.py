"""Real everything: a throwaway migrated Postgres database, the app role, signed JWTs, the real app."""

import time
import uuid
from collections.abc import Iterator
from pathlib import Path

import jwt
import pytest
from alembic import command
from alembic.config import Config
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url

from app import create_app
from common import auth
from db import config as dbconfig
from db.session import ensure_student
from identity_consent.deps import require_consent
from identity_consent.router import router

API_DIR = Path(__file__).resolve().parents[3]
SECRET = "test-secret-which-is-long-enough-for-hs256-use"


def token_for(auth_user_id: str) -> str:
    claims = {"sub": auth_user_id, "aud": "authenticated", "exp": int(time.time()) + 3600}
    return jwt.encode(claims, SECRET, algorithm="HS256")


def migrate_to_head(engine: Engine) -> None:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


@pytest.fixture(scope="module")
def owner_engine() -> Iterator[Engine]:
    """Owner engine of a fresh database migrated to head. Used to seed and to look from outside RLS."""
    admin = create_engine(dbconfig.test_owner_url(), isolation_level="AUTOCOMMIT")
    name = f"studytwin_t_{uuid.uuid4().hex[:12]}"
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine = create_engine(make_url(dbconfig.test_owner_url()).set(database=name))
    migrate_to_head(engine)
    yield engine
    engine.dispose()
    with admin.connect() as conn:
        conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
    admin.dispose()


@pytest.fixture(scope="module")
def app_engine(owner_engine: Engine) -> Iterator[Engine]:
    engine = create_engine(dbconfig.app_url(owner_engine.url))
    yield engine
    engine.dispose()


@pytest.fixture(scope="module")
def client(owner_engine: Engine) -> Iterator[TestClient]:
    mp = pytest.MonkeyPatch()
    mp.setenv("SUPABASE_JWT_SECRET", SECRET)
    mp.setenv("APP_DATABASE_URL", dbconfig.app_url(owner_engine.url).render_as_string(hide_password=False))
    auth.get_engine.cache_clear()
    app = create_app()
    app.include_router(router)
    # What any other component's route looks like when it uses the consent gate.
    other_component = APIRouter()

    @other_component.get("/api/v1/needs-consent")
    def needs_consent(student_id: uuid.UUID = Depends(require_consent)):
        return {"student_id": str(student_id)}

    app.include_router(other_component)
    yield TestClient(app)
    auth.get_engine.cache_clear()
    mp.undo()


class Student:
    """A signed-in student: a real token, helpers that call the real API."""

    def __init__(self, client: TestClient, engine: Engine):
        self.client, self.engine = client, engine
        self.auth_user_id = f"auth-{uuid.uuid4()}"
        self.headers = {"Authorization": f"Bearer {token_for(self.auth_user_id)}"}

    def get(self, path, **kw):
        return self.client.get(f"/api/v1{path}", headers=self.headers, **kw)

    def put(self, path, json=None, **kw):
        return self.client.put(f"/api/v1{path}", headers=self.headers, json=json, **kw)

    def post(self, path, json=None, **kw):
        return self.client.post(f"/api/v1{path}", headers=self.headers, json=json, **kw)

    def delete(self, path, **kw):
        return self.client.delete(f"/api/v1{path}", headers=self.headers, **kw)

    @property
    def id(self) -> uuid.UUID:
        return ensure_student(self.engine, self.auth_user_id)


@pytest.fixture
def student(client, app_engine) -> Student:
    return Student(client, app_engine)


@pytest.fixture
def other_student(client, app_engine) -> Student:
    return Student(client, app_engine)
