"""Real Postgres, real migrations, real signed JWTs, real FastAPI app. No mocks."""

import time
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import jwt
import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url

from common import auth
from common.errors import install_error_handlers
from db import config as dbconfig
from events_audit.router import create_router

API_DIR = Path(__file__).resolve().parents[3]
SECRET = "test-secret-which-is-long-enough-for-hs256-use"


def _migrate(engine: Engine) -> None:
    with engine.begin() as conn:
        cfg = Config(str(API_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


@pytest.fixture(scope="module")
def owner_engine() -> Iterator[Engine]:
    """Owner engine of a throwaway database migrated to head."""
    admin = create_engine(dbconfig.test_owner_url(), isolation_level="AUTOCOMMIT")
    name = f"studytwin_t_{uuid.uuid4().hex[:12]}"
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine = create_engine(make_url(dbconfig.test_owner_url()).set(database=name))
    _migrate(engine)
    yield engine
    engine.dispose()
    with admin.connect() as conn:
        conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
    admin.dispose()


@pytest.fixture(scope="module")
def app_engine(owner_engine: Engine) -> Iterator[Engine]:
    """Connected as the non-superuser app role, so row-level security applies."""
    engine = create_engine(dbconfig.app_url(owner_engine.url))
    yield engine
    engine.dispose()


class Clock:
    """A settable clock injected into the timer, like llm's LimitGate takes one."""

    def __init__(self) -> None:
        self.now = datetime.now(UTC)

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **kw) -> None:
        self.now += timedelta(**kw)


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def client(monkeypatch, app_engine, clock) -> Iterator[TestClient]:
    monkeypatch.setenv("SUPABASE_JWT_SECRET", SECRET)
    monkeypatch.setenv("APP_DATABASE_URL", app_engine.url.render_as_string(hide_password=False))
    auth.get_engine.cache_clear()
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(create_router(clock))
    yield TestClient(app)
    auth.get_engine.cache_clear()


def make_token(sub: str | None = None) -> str:
    sub = sub or f"auth-{uuid.uuid4()}"
    return jwt.encode({"sub": sub, "aud": "authenticated", "exp": int(time.time()) + 3600}, SECRET, algorithm="HS256")


def headers(token: str | None = None) -> dict:
    return {"Authorization": f"Bearer {token or make_token()}"}
