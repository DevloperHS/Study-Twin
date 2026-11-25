"""Real everything: a throwaway migrated Postgres database, the app role, signed JWTs, the real app."""

import json
import time
import uuid
from collections.abc import Iterator
from datetime import datetime, timedelta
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
from identity_consent.router import router as consent_router
from revision.router import router as revision_router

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
    engine = create_engine(dbconfig.app_url(owner_engine.url), pool_size=20)
    yield engine
    engine.dispose()


@pytest.fixture(scope="module")
def client(owner_engine: Engine) -> Iterator[TestClient]:
    mp = pytest.MonkeyPatch()
    mp.setenv("SUPABASE_JWT_SECRET", SECRET)
    mp.setenv("APP_DATABASE_URL", dbconfig.app_url(owner_engine.url).render_as_string(hide_password=False))
    auth.get_engine.cache_clear()
    app = create_app()
    app.include_router(consent_router)
    app.include_router(revision_router)
    yield TestClient(app)
    auth.get_engine.cache_clear()
    mp.undo()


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

    @property
    def id(self) -> uuid.UUID:
        return ensure_student(self.engine, self.auth_user_id)


@pytest.fixture
def student(client, app_engine) -> Student:
    return Student(client, app_engine)


@pytest.fixture
def other_student(client, app_engine) -> Student:
    return Student(client, app_engine)


@pytest.fixture
def no_consent_student(client, app_engine) -> Student:
    return Student(client, app_engine, consent=False)


class World:
    """Seeds content and student rows with the owner engine (outside RLS)."""

    def __init__(self, engine: Engine):
        self.engine = engine
        self._versions: dict[uuid.UUID, int] = {}

    def _run(self, sql: str, params: dict) -> None:
        with self.engine.begin() as conn:
            conn.execute(text(sql), params)

    def chapter(self) -> str:
        """A chapter name no other test uses."""
        return f"Chapter-{uuid.uuid4().hex[:8]}"

    def concept(self, name: str, chapter: str, prereqs=(), difficulty: int = 3, subject: str = "Maths",
                status: str = "approved") -> uuid.UUID:
        cid = uuid.uuid4()
        self._run(
            "INSERT INTO concepts (id, slug, subject, chapter, name, difficulty, sources, status, approved_by) "
            "VALUES (:i, :s, :sub, :ch, :n, :d, '[\"src\"]'::jsonb, :st, 'tester')",
            {"i": cid, "s": f"{name}-{uuid.uuid4().hex[:8]}", "sub": subject, "ch": chapter, "n": name,
             "d": difficulty, "st": status},
        )
        for p in prereqs:
            self._run("INSERT INTO concept_edges (concept_id, prerequisite_id) VALUES (:c, :p)", {"c": cid, "p": p})
        return cid

    def block(self, concept_id: uuid.UUID, kind: str, body: str = "body") -> uuid.UUID:
        bid = uuid.uuid4()
        self._run(
            "INSERT INTO lesson_blocks (id, concept_id, position, kind, body, status, approved_by) VALUES "
            "(:i, :c, (SELECT coalesce(max(position), 0) + 1 FROM lesson_blocks WHERE concept_id = :c), "
            ":k, :b, 'approved', 'tester')",
            {"i": bid, "c": concept_id, "k": kind, "b": body},
        )
        return bid

    def question(self, concept_id: uuid.UUID, stem: str = "What is 2 + 2?") -> uuid.UUID:
        qid = uuid.uuid4()
        version = self._versions.get(concept_id, 0) + 1
        self._versions[concept_id] = version
        options = json.dumps([{"id": o, "text": f"option {o}"} for o in "abcd"])
        self._run(
            "INSERT INTO questions (id, concept_id, purpose, kind, stem, options, version, status, approved_by) "
            "VALUES (:i, :c, 'A', 'mcq', :s, CAST(:o AS jsonb), :v, 'approved', 'tester')",
            {"i": qid, "c": concept_id, "s": stem, "o": options, "v": version},
        )
        self._run("INSERT INTO answer_keys (question_id, correct_option_ids) VALUES (:q, '[\"a\"]'::jsonb)",
                  {"q": qid})
        return qid

    def attempt(self, student_id: uuid.UUID, question_id: uuid.UUID, correct: bool, at: datetime,
                confidence: str | None = "fairly_sure") -> None:
        self._run(
            "INSERT INTO attempts (student_id, question_id, question_version, response, is_correct, score, "
            "confidence, created_at) VALUES (:s, :q, 1, '{}'::jsonb, :c, :sc, :conf, :at)",
            {"s": student_id, "q": question_id, "c": correct, "sc": 1.0 if correct else 0.0, "conf": confidence,
             "at": at},
        )

    def attempts(self, student_id: uuid.UUID, concept_id: uuid.UUID, results: list[bool], start: datetime,
                 step_hours: float = 1.0) -> uuid.UUID:
        """One new question answered len(results) times, oldest first. Returns the question id."""
        qid = self.question(concept_id)
        for i, ok in enumerate(results):
            self.attempt(student_id, qid, ok, start + timedelta(hours=step_hours * i))
        return qid

    def mastery(self, student_id: uuid.UUID, concept_id: uuid.UUID, state: str, mastery: float = 0.4,
                evidence: int = 3, last_practised_at: datetime | None = None, c_passed: bool = False) -> None:
        self._run(
            "INSERT INTO mastery_states (student_id, concept_id, mastery, evidence_count, state, "
            "misconception_passed, last_practised_at) VALUES (:s, :c, :m, :e, :st, :p, :l)",
            {"s": student_id, "c": concept_id, "m": mastery, "e": evidence, "st": state, "p": c_passed,
             "l": last_practised_at},
        )

    def session(self, student_id: uuid.UUID) -> uuid.UUID:
        sid = uuid.uuid4()
        self._run("INSERT INTO study_sessions (id, student_id) VALUES (:i, :s)", {"i": sid, "s": student_id})
        return sid

    def note(self, student_id: uuid.UUID, concept_id: uuid.UUID, note_text: str) -> uuid.UUID:
        nid = uuid.uuid4()
        self._run(
            "INSERT INTO saved_notes (id, student_id, concept_id, selected_text, note_text) "
            "VALUES (:i, :s, :c, 'sel', :t)", {"i": nid, "s": student_id, "c": concept_id, "t": note_text})
        return nid

    def misconception(self, student_id: uuid.UUID, concept_id: uuid.UUID, belief: str, evidence: int,
                      status: str = "confirmed") -> None:
        self._run(
            "INSERT INTO misconceptions (student_id, concept_id, belief_key, belief, hypothesis, evidence, status) "
            "VALUES (:s, :c, :k, :b, 'h', CAST(:e AS jsonb), :st)",
            {"s": student_id, "c": concept_id, "k": belief.lower().replace(" ", "-"), "b": belief,
             "e": json.dumps([str(uuid.uuid4()) for _ in range(evidence)]), "st": status},
        )

    def events(self, student_id: uuid.UUID, event_type: str) -> list[dict]:
        with self.engine.connect() as conn:
            rows = conn.execute(
                text("SELECT concept_id, session_id, details FROM learning_events "
                     "WHERE student_id = :s AND type = :t ORDER BY id"), {"s": student_id, "t": event_type})
            return [dict(r._mapping) for r in rows]


@pytest.fixture
def world(owner_engine) -> World:
    return World(owner_engine)
