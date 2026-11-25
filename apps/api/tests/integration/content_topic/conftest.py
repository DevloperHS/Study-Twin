"""Real Postgres: a throwaway database per test, migrated with the real migrations, plus real content files."""

import shutil
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url

from db import config as dbconfig
from tests.unit.content_topic.builders import chapter_files, edit_json, write_chapter

API_DIR = Path(__file__).resolve().parents[3]
FIXTURES = API_DIR / "tests" / "fixtures" / "content"


def _migrate(engine: Engine) -> None:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


@pytest.fixture(scope="session")
def admin_engine() -> Iterator[Engine]:
    engine = create_engine(dbconfig.test_owner_url(), isolation_level="AUTOCOMMIT")
    yield engine
    engine.dispose()


@pytest.fixture
def owner_engine(admin_engine: Engine) -> Iterator[Engine]:
    """Owner engine of a brand new migrated database. Dropped after the test."""
    name = f"studytwin_t_{uuid.uuid4().hex[:12]}"
    with admin_engine.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine = create_engine(make_url(dbconfig.test_owner_url()).set(database=name))
    _migrate(engine)
    yield engine
    engine.dispose()
    with admin_engine.connect() as conn:
        conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))


@pytest.fixture
def app_engine(owner_engine: Engine) -> Iterator[Engine]:
    """Engine connected as the non-superuser app role: row-level security applies."""
    engine = create_engine(dbconfig.app_url(owner_engine.url))
    yield engine
    engine.dispose()


@pytest.fixture
def content_root(tmp_path) -> Path:
    """A writable copy of the valid fixture chapters (all draft)."""
    shutil.copytree(FIXTURES / "valid", tmp_path / "content")
    return tmp_path / "content"


def approved_chapter(root: Path, reviewer: str = "Dr Rao") -> Path:
    """Write a tiny chapter that a person has already approved in the file (for read API tests)."""
    graph = {"ap.base": [], "ap.next": ["ap.base"]}
    write_chapter(root, "physics", "approved-ch", chapter_files("physics", "approved-ch", graph, "approved", reviewer))
    return root


def approve_everything(root, reviewer="Dr Rao", chapters=("mini-diff", "mini-apps")):
    for chapter in chapters:
        d = root / "maths" / chapter

        def change(data):
            for k in ("concepts", "blocks", "questions"):
                for item in data.get(k, []):
                    item.update(status="approved", approved_by=reviewer)
            if "overview" in data:
                data.update(status="approved", approved_by=reviewer)
        for name in ("chapter", "lessons", "questions"):
            edit_json(d, name, change)
