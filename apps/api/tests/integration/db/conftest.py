"""Real-Postgres fixtures. Every test database is a throwaway copy created on the test server,
so parallel suites never share or wipe each other's data."""

import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url

from db import config as dbconfig

API_DIR = Path(__file__).resolve().parents[3]


def alembic_config(connection) -> Config:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
    cfg.attributes["connection"] = connection
    return cfg


def migrate(engine: Engine, action: str, revision: str) -> None:
    with engine.begin() as conn:
        getattr(command, action)(alembic_config(conn), revision)


@pytest.fixture(scope="session")
def admin_engine() -> Iterator[Engine]:
    engine = create_engine(dbconfig.test_owner_url(), isolation_level="AUTOCOMMIT")
    yield engine
    engine.dispose()


@pytest.fixture
def make_database(admin_engine: Engine) -> Iterator:
    """Factory: returns the owner Engine of a brand new empty database."""
    created: list[tuple[str, Engine]] = []

    def factory() -> Engine:
        name = f"studytwin_t_{uuid.uuid4().hex[:12]}"
        with admin_engine.connect() as conn:
            conn.execute(text(f'CREATE DATABASE "{name}"'))
        engine = create_engine(make_url(dbconfig.test_owner_url()).set(database=name))
        created.append((name, engine))
        return engine

    yield factory
    for name, engine in created:
        engine.dispose()
        with admin_engine.connect() as conn:
            conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))


@pytest.fixture(scope="module")
def migrated(admin_engine: Engine) -> Iterator[Engine]:
    """Owner engine of a database migrated to head. Shared by a module's tests."""
    name = f"studytwin_t_{uuid.uuid4().hex[:12]}"
    with admin_engine.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine = create_engine(make_url(dbconfig.test_owner_url()).set(database=name))
    migrate(engine, "upgrade", "head")
    yield engine
    engine.dispose()
    with admin_engine.connect() as conn:
        conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))


@pytest.fixture(scope="module")
def app_engine(migrated: Engine) -> Iterator[Engine]:
    """Engine connected as the non-superuser app role (RLS applies)."""
    engine = create_engine(dbconfig.app_url(migrated.url))
    yield engine
    engine.dispose()
