"""Real everything: a throwaway migrated Postgres database, the app role, signed JWTs, the real app.

Content is real files, validated and imported by the real importer with the owner role, then approved the way a
person would (the file says approved, with a reviewer name). Students sign in and accept the policy through the real
routes. Visual routes are mounted behind the consent gate, as the coordinator mounts them.
"""

import shutil
import time
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import jwt
import pytest
from alembic import command
from alembic.config import Config
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url

from app import create_app
from common import auth
from content_topic.ids import block_uuid, concept_uuid
from content_topic.importer import import_tree
from content_topic.router import router as content_router
from content_topic.widgets import WIDGET_SCHEMA_DIR
from db import config as dbconfig
from db.session import ensure_student, student_session
from events_audit.router import create_router as events_router
from identity_consent.deps import require_consent
from learner_model.router import router as learner_router
from learner_model.schemas import AttemptIn
from tests.unit.content_topic.builders import write_chapter
from tests.unit.visuals.builders import chapter_with_interactive
from visuals.router import router as visuals_router

API_DIR = Path(__file__).resolve().parents[3]
BASE = datetime(2026, 3, 2, 9, 0, tzinfo=UTC)
SECRET = "test-secret-which-is-long-enough-for-hs256-use"


def token_for(auth_user_id: str) -> str:
    return jwt.encode({"sub": auth_user_id, "aud": "authenticated", "exp": int(time.time()) + 3600}, SECRET,
                      algorithm="HS256")


def _migrate(engine: Engine) -> None:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


@pytest.fixture(scope="module")
def owner_engine() -> Iterator[Engine]:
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
    engine = create_engine(dbconfig.app_url(owner_engine.url))
    yield engine
    engine.dispose()


@pytest.fixture(scope="module")
def widget_dir(tmp_path_factory) -> Path:
    """A copy of the real widget schema folder, so a test can add a start case or a second widget."""
    target = tmp_path_factory.mktemp("widgets")
    for f in WIDGET_SCHEMA_DIR.glob("*.json"):
        shutil.copy(f, target / f.name)
    return target


@pytest.fixture(scope="module")
def client(owner_engine: Engine, widget_dir: Path) -> Iterator[TestClient]:
    from visuals.router import widget_schema_dir
    mp = pytest.MonkeyPatch()
    mp.setenv("SUPABASE_JWT_SECRET", SECRET)
    mp.setenv("APP_DATABASE_URL", dbconfig.app_url(owner_engine.url).render_as_string(hide_password=False))
    auth.get_engine.cache_clear()
    app = create_app()
    gate = [Depends(require_consent)]
    app.include_router(visuals_router, dependencies=gate)
    app.include_router(content_router, dependencies=gate)
    app.include_router(learner_router)
    app.include_router(events_router())
    app.dependency_overrides[widget_schema_dir] = lambda: widget_dir  # the real function, another real folder
    yield TestClient(app)
    auth.get_engine.cache_clear()
    mp.undo()


class Person:
    """A signed-in student who accepted the policy."""

    def __init__(self, client: TestClient, engine: Engine, consent: bool = True):
        self.client, self.engine = client, engine
        self.auth_user_id = f"auth-{uuid.uuid4()}"
        self.headers = {"Authorization": f"Bearer {token_for(self.auth_user_id)}"}
        self.id = ensure_student(engine, self.auth_user_id)
        if consent:
            version = client.get("/api/v1/consent", headers=self.headers).json()["policy"]["version"]
            r = client.post("/api/v1/consent", headers=self.headers,
                            json={"policy_version": version, "ai_processing_acknowledged": True})
            assert r.status_code == 200, r.text

    def get(self, path, **kw):
        return self.client.get(f"/api/v1{path}", headers=self.headers, **kw)

    def post(self, path, json=None):
        return self.client.post(f"/api/v1{path}", headers=self.headers, json=json)

    def answer(self, question_id: uuid.UUID, correct: bool, n: int = 1, day: float = 0.0,
               context: str = "topic_test") -> None:
        """Hand `n` graded answers to the learner model, as the assessment component does."""
        from learner_model import service
        with student_session(self.engine, self.id) as s:
            for _ in range(n):
                service.record_attempt(s, self.id, AttemptIn(
                    attempt_id=uuid.uuid4(), question_id=question_id, correct=correct, score=1.0 if correct else 0.0,
                    response={"selected": ["a"]}, confidence="fairly_sure", response_ms=3000, context=context,
                    occurred_at=BASE + timedelta(days=day)))


class Chapter:
    """One imported chapter with an interactive block on its first concept."""

    def __init__(self, owner: Engine, root: Path, widget_dir: Path, graph: dict, status: str, start=None, **over):
        self.owner, self.slug, self.graph = owner, f"ch-{uuid.uuid4().hex[:8]}", graph
        self.concepts = {c: f"{self.slug}.{c}" for c in graph}  # short name -> file id
        if start is not None:  # the block lists which start case exposes the first concept's first named belief
            over["belief_starts"] = {self.belief_id(next(iter(graph))): start}
        files = chapter_with_interactive(
            "maths", self.slug, {self.concepts[c]: [self.concepts[p] for p in ps] for c, ps in graph.items()},
            status, "Dr Rao" if status == "approved" else None, **over)
        self.files = files
        write_chapter(root, "maths", self.slug, files)
        self.report = import_tree(owner, root, widget_dir)

    def concept_id(self, short: str) -> uuid.UUID:
        return concept_uuid(self.concepts[short])

    def block_id(self, short: str | None = None, n: int = 1, version: int = 1) -> uuid.UUID:
        first = short or next(iter(self.graph))
        return block_uuid(f"{self.concepts[first]}.i{n}", version)

    def question_id(self, short: str, purpose: str = "A") -> uuid.UUID:
        from content_topic.ids import question_uuid
        return question_uuid(f"{self.concepts[short]}.q{purpose.lower()}", 1)

    def belief_id(self, short: str) -> str:
        """The first named wrong belief of a concept's question A (a file id)."""
        return f"{self.concepts[short]}.qa.bel-b"


@pytest.fixture
def make_chapter(owner_engine, widget_dir, tmp_path):
    def make(graph=None, status="approved", **over) -> Chapter:
        return Chapter(owner_engine, tmp_path / f"c{uuid.uuid4().hex[:6]}", widget_dir,
                       graph or {"one": [], "two": ["one"]}, status, **over)
    return make


@pytest.fixture
def person(client, app_engine) -> Person:
    return Person(client, app_engine)


@pytest.fixture
def other_person(client, app_engine) -> Person:
    return Person(client, app_engine)
