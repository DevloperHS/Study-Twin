"""Real everything: a throwaway migrated Postgres database, the app role, signed JWTs, the real app.

Content (concepts, edges, questions) and attempts are seeded as the owner role, the way the content
importer and the assessment component would. Student-facing calls go through the app role.
"""

import time
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

import jwt
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url

from app import create_app
from common import auth
from db import config as dbconfig
from db.session import ensure_student, student_session
from misconception.router import router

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


@pytest.fixture
def new_app_engine(owner_engine: Engine) -> Iterator[Engine]:
    """A second, separate connection pool: what a restarted server would have."""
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
    yield TestClient(app)
    auth.get_engine.cache_clear()
    mp.undo()


class Student:
    """A signed-in student with consent given: real token, real API."""

    def __init__(self, client: TestClient, engine: Engine, consent: bool = True):
        self.client, self.engine = client, engine
        self.auth_user_id = f"auth-{uuid.uuid4()}"
        self.headers = {"Authorization": f"Bearer {token_for(self.auth_user_id)}"}
        if consent:
            version = self.client.get("/api/v1/consent", headers=self.headers).json()["policy"]["version"]
            body = {"policy_version": version, "ai_processing_acknowledged": True}
            assert self.client.post("/api/v1/consent", headers=self.headers, json=body).status_code == 200

    def get(self, path, **kw):
        return self.client.get(f"/api/v1{path}", headers=self.headers, **kw)

    def post(self, path, json=None, **kw):
        return self.client.post(f"/api/v1{path}", headers=self.headers, json=json, **kw)

    @property
    def id(self) -> uuid.UUID:
        return ensure_student(self.engine, self.auth_user_id)

    def session(self):
        """An open student session on the app role (row-level security on)."""
        return student_session(self.engine, self.id)


@pytest.fixture
def student(client, app_engine) -> Student:
    return Student(client, app_engine)


@pytest.fixture
def make_student(client, app_engine):
    return lambda consent=True: Student(client, app_engine, consent)


@pytest.fixture
def other_student(client, app_engine) -> Student:
    return Student(client, app_engine)


class Content:
    """Seeds approved content and attempts as the owner role."""

    def __init__(self, owner: Engine):
        self.owner = owner
        self._versions: dict[tuple[uuid.UUID, str], int] = {}

    def concept(self, name: str = "Concept", chapter: str = "ch1", status: str = "approved") -> uuid.UUID:
        cid = uuid.uuid4()
        with self.owner.begin() as c:
            c.execute(text(
                "INSERT INTO concepts (id, slug, subject, chapter, name, status, approved_by, sources) "
                "VALUES (:i, :s, 'maths', :ch, :n, :st, 'tester', '[\"book\"]'::jsonb)"),
                {"i": cid, "s": f"c-{cid}", "ch": chapter, "n": name, "st": status})
        return cid

    def edge(self, concept: uuid.UUID, prerequisite: uuid.UUID) -> None:
        with self.owner.begin() as c:
            c.execute(text("INSERT INTO concept_edges (concept_id, prerequisite_id) VALUES (:a, :b) "
                           "ON CONFLICT DO NOTHING"), {"a": concept, "b": prerequisite})

    def question(self, concept: uuid.UUID, purpose: str = "C") -> uuid.UUID:
        qid = uuid.uuid4()
        kind, n = ("mcq", 4) if purpose == "A" else ("msq", 5)
        version = self._versions[(concept, purpose)] = self._versions.get((concept, purpose), 0) + 1
        options = ",".join(f'{{"id": "o{i}", "text": "option {i}"}}' for i in range(n))
        with self.owner.begin() as c:
            c.execute(text(
                "INSERT INTO questions (id, concept_id, purpose, kind, stem, options, version, status, approved_by) "
                "VALUES (:i, :c, :p, :k, 'stem', CAST(:o AS jsonb), :v, 'approved', 'tester')"),
                {"i": qid, "c": concept, "p": purpose, "k": kind, "o": f"[{options}]", "v": version})
        return qid

    def attempt(self, student_id: uuid.UUID, question_id: uuid.UUID, correct: bool = False) -> None:
        with self.owner.begin() as c:
            c.execute(text(
                "INSERT INTO attempts (student_id, question_id, question_version, response, is_correct, score) "
                "VALUES (:s, :q, 1, '{}'::jsonb, :ok, :sc)"),
                {"s": student_id, "q": question_id, "ok": correct, "sc": 1.0 if correct else 0.0})

    def mastery(self, student_id: uuid.UUID, concept: uuid.UUID, state: str, mastery: float, evidence: int) -> None:
        with self.owner.begin() as c:
            c.execute(text(
                "INSERT INTO mastery_states (student_id, concept_id, mastery, evidence_count, state, misconception_passed, "
                "last_practised_at) VALUES (:s, :c, :m, :e, :st, :p, :t)"),
                {"s": student_id, "c": concept, "m": mastery, "e": evidence, "st": state, "p": state in ("understood", "solid"),
                 "t": datetime.now(UTC)})


@pytest.fixture
def content(owner_engine) -> Content:
    return Content(owner_engine)
