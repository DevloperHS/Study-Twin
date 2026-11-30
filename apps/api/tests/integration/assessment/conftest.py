"""Real everything: a throwaway migrated Postgres database, the app role, signed JWTs, the real app.

Content is seeded as real approved concepts, questions and answer keys through the owner engine.
"""

import json
import time
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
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
from db.session import ensure_student

API_DIR = Path(__file__).resolve().parents[3]
SECRET = "test-secret-which-is-long-enough-for-hs256-use"
MCQ_OPTIONS, MSQ_OPTIONS = "abcd", "abcde"
CORRECT = {"A": ["a"], "B": ["a", "b", "c"], "C": ["b", "d"]}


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
    engine = create_engine(dbconfig.app_url(owner_engine.url), pool_size=20)
    yield engine
    engine.dispose()


def build_client(owner_engine: Engine) -> TestClient:
    """A new app with a new engine pool: what a restarted server looks like."""

    auth.get_engine.cache_clear()
    app = create_app()
    return TestClient(app)


@pytest.fixture(scope="module")
def client(owner_engine: Engine) -> Iterator[TestClient]:
    mp = pytest.MonkeyPatch()
    mp.setenv("SUPABASE_JWT_SECRET", SECRET)
    mp.setenv("APP_DATABASE_URL", dbconfig.app_url(owner_engine.url).render_as_string(hide_password=False))
    yield build_client(owner_engine)
    auth.get_engine.cache_clear()
    mp.undo()


@pytest.fixture
def restart(owner_engine: Engine, client: TestClient) -> Callable[[], TestClient]:
    """Returns a function that builds a brand new app, engine pool and client (a server restart)."""
    return lambda: build_client(owner_engine)


class Student:
    """A signed-in student (consent given unless asked otherwise): a real token and real API calls."""

    def __init__(self, client: TestClient, engine: Engine, consent: bool = True):
        self.client, self.engine = client, engine
        self.auth_user_id = f"auth-{uuid.uuid4()}"
        self.headers = {"Authorization": f"Bearer {token_for(self.auth_user_id)}"}
        if consent:
            policy = self.get("/consent").json()["policy"]
            body = {"policy_version": policy["version"], "ai_processing_acknowledged": True}
            assert self.post("/consent", body).status_code == 200

    def get(self, path, **kw):
        return self.client.get(f"/api/v1{path}", headers=self.headers, **kw)

    def post(self, path, json=None, **kw):
        return self.client.post(f"/api/v1{path}", headers=self.headers, json=json, **kw)

    def put(self, path, json=None, **kw):
        return self.client.put(f"/api/v1{path}", headers=self.headers, json=json, **kw)

    def start(self, kind: str, body: dict):
        return self.post(f"/assessment/{kind}", body)

    def run(self, kind: str, run_id: str):
        return self.get(f"/assessment/{kind}/{run_id}")

    def answer(self, kind: str, run_id: str, q, selected, confidence: str = "fairly_sure", **extra):
        body = {"question_id": str(q.id), "selected": selected, "confidence": confidence, **extra}
        return self.post(f"/assessment/{kind}/{run_id}/answers", body)

    def finish(self, kind: str, run_id: str):
        return self.post(f"/assessment/{kind}/{run_id}/finish", {})

    def using(self, client: TestClient) -> "Student":
        """The same student (same token) talking to another (restarted) app."""
        clone = object.__new__(Student)
        clone.client, clone.engine = client, self.engine
        clone.auth_user_id, clone.headers = self.auth_user_id, self.headers
        return clone

    @property
    def id(self) -> uuid.UUID:
        return ensure_student(self.engine, self.auth_user_id)


@pytest.fixture
def student(client, app_engine) -> Student:
    return Student(client, app_engine)


@pytest.fixture
def make_student(client, app_engine) -> Callable[[], Student]:
    return lambda: Student(client, app_engine)


@pytest.fixture
def other_student(client, app_engine) -> Student:
    return Student(client, app_engine)


@pytest.fixture
def no_consent_student(client, app_engine) -> Student:
    return Student(client, app_engine, consent=False)


@dataclass
class Q:
    """A seeded question with its key, for tests to build answers from. Never sent by the API."""

    id: uuid.UUID
    concept_id: uuid.UUID
    purpose: str
    options: str
    correct: list[str]
    beliefs: dict[str, str]
    stem: str
    extra: dict = field(default_factory=dict)

    @property
    def wrong(self) -> list[str]:
        return [o for o in self.options if o not in self.correct]

    def right_answer(self) -> list[str]:
        return list(self.correct)

    def wrong_answer(self) -> list[str]:
        """Every decision wrong: all wrong options chosen and no right one (MCQ: one wrong option)."""
        return self.wrong[:1] if self.purpose == "A" else self.wrong

    def one_slip(self) -> list[str]:
        """One wrong decision: the right set plus one wrong option (MSQ pass at exactly 0.6)."""
        return [*self.correct, self.wrong[0]]


class World:
    """Seeds real approved content with the owner engine (outside RLS)."""

    def __init__(self, engine: Engine):
        self.engine = engine

    def _run(self, sql: str, params: dict | None = None) -> None:
        with self.engine.begin() as conn:
            conn.execute(text(sql), params or {})

    def chapter(self) -> str:
        return f"Chapter-{uuid.uuid4().hex[:8]}"

    def concept(self, name: str, chapter: str, prereqs=(), difficulty: int = 3, subject: str = "Maths",
                status: str = "approved") -> uuid.UUID:
        cid = uuid.uuid4()
        self._run(
            "INSERT INTO concepts (id, slug, subject, chapter, name, difficulty, sources, status, approved_by) "
            "VALUES (:i, :s, :sub, :ch, :n, :d, '[\"src\"]'::jsonb, :st, 'tester')",
            {"i": cid, "s": f"{name.lower().replace(' ', '-')}-{uuid.uuid4().hex[:8]}", "sub": subject,
             "ch": chapter, "n": name, "d": difficulty, "st": status},
        )
        for p in prereqs:
            self._run("INSERT INTO concept_edges (concept_id, prerequisite_id) VALUES (:c, :p)", {"c": cid, "p": p})
        return cid

    def question(self, concept_id: uuid.UUID, purpose: str, *, version: int = 1, status: str = "approved",
                 correct: list[str] | None = None, beliefs: dict[str, str] | None = None,
                 numeric_key: dict | None = None, stem: str | None = None) -> Q:
        options = MCQ_OPTIONS if purpose == "A" else MSQ_OPTIONS
        correct = correct if correct is not None else list(CORRECT[purpose])
        tag = uuid.uuid4().hex[:6]
        beliefs = beliefs if beliefs is not None else {
            o: f"belief-{purpose.lower()}-{o}-{tag}" for o in options if o not in correct}
        qid = uuid.uuid4()
        stem = stem or f"Scenario {tag}.\n\nWhich of these is true? ({purpose})"
        self._run(
            "INSERT INTO questions (id, concept_id, purpose, kind, stem, options, version, status, approved_by) "
            "VALUES (:i, :c, :p, :k, :s, CAST(:o AS jsonb), :v, :st, 'tester')",
            {"i": qid, "c": concept_id, "p": purpose, "k": "mcq" if purpose == "A" else "msq", "s": stem,
             "o": json.dumps([{"id": o, "text": f"option text {o} {tag}"} for o in options]), "v": version,
             "st": status},
        )
        self._run(
            "INSERT INTO answer_keys (question_id, correct_option_ids, option_beliefs, numeric_key, explanation) "
            "VALUES (:q, CAST(:c AS jsonb), CAST(:b AS jsonb), CAST(:n AS jsonb), 'secret explanation')",
            {"q": qid, "c": json.dumps(correct), "b": json.dumps(beliefs),
             "n": json.dumps(numeric_key) if numeric_key else None},
        )
        return Q(qid, concept_id, purpose, options, correct, beliefs, stem)

    def full_concept(self, name: str, chapter: str, prereqs=(), difficulty: int = 3) -> tuple[uuid.UUID, dict[str, Q]]:
        cid = self.concept(name, chapter, prereqs, difficulty)
        return cid, {p: self.question(cid, p) for p in "ABC"}

    def block(self, concept_id: uuid.UUID, kind: str, body: str) -> uuid.UUID:
        bid = uuid.uuid4()
        self._run(
            "INSERT INTO lesson_blocks (id, concept_id, position, kind, body, status, approved_by) VALUES "
            "(:i, :c, (SELECT coalesce(max(position), 0) + 1 FROM lesson_blocks WHERE concept_id = :c), "
            ":k, :b, 'approved', 'tester')", {"i": bid, "c": concept_id, "k": kind, "b": body})
        return bid

    def chapter_overview(self, anchor: uuid.UUID, chapter: str, title: str, subject: str = "Maths") -> None:
        """The approved overview block that makes a chapter exist for students (it has no table of its own)."""
        from content_topic.ids import OVERVIEW_KIND, chapter_uuid

        body = json.dumps({"chapter_id": str(chapter_uuid(subject, chapter)), "subject": subject, "chapter": chapter,
                           "title": title, "covers": "c", "why_it_matters": "w", "leads_to": "l"})
        self._run(
            "INSERT INTO lesson_blocks (id, concept_id, position, kind, body, status, approved_by) "
            "VALUES (:i, :c, 0, :k, :b, 'approved', 'tester')",
            {"i": uuid.uuid4(), "c": anchor, "k": OVERVIEW_KIND, "b": body})

    def session(self, student_id: uuid.UUID) -> uuid.UUID:
        sid = uuid.uuid4()
        self._run("INSERT INTO study_sessions (id, student_id) VALUES (:i, :s)", {"i": sid, "s": student_id})
        return sid

    def pull(self, question_id: uuid.UUID) -> None:
        self._run("UPDATE questions SET status = 'pulled' WHERE id = :i", {"i": question_id})

    def events(self, student_id: uuid.UUID, event_type: str) -> list[dict]:
        with self.engine.connect() as conn:
            rows = conn.execute(
                text("SELECT concept_id, details FROM learning_events WHERE student_id = :s AND type = :t "
                     "ORDER BY id"), {"s": student_id, "t": event_type})
            return [dict(r._mapping) for r in rows]

    def scalar(self, sql: str, params: dict | None = None):
        with self.engine.connect() as conn:
            return conn.execute(text(sql), params or {}).scalar()


@pytest.fixture
def world(owner_engine) -> World:
    return World(owner_engine)
