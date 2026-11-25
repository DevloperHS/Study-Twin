"""Real everything: a throwaway migrated Postgres database, the app role, signed JWTs, the real app.

`world` seeds approved content (as the importer would, with the owner role) and creates students
who have signed in and accepted the policy through the real routes.
"""

import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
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
from learner_model.router import router
from learner_model.schemas import AttemptIn

API_DIR = Path(__file__).resolve().parents[3]
SECRET = "test-secret-which-is-long-enough-for-hs256-use"
BASE = datetime(2026, 3, 2, 9, 0, tzinfo=UTC)
OPTIONS4 = '[{"id":"a","text":"w"},{"id":"b","text":"x"},{"id":"c","text":"y"},{"id":"d","text":"z"}]'
OPTIONS5 = '[{"id":"a","text":"v"},{"id":"b","text":"w"},{"id":"c","text":"x"},{"id":"d","text":"y"},{"id":"e","text":"z"}]'


def token_for(auth_user_id: str) -> str:
    claims = {"sub": auth_user_id, "aud": "authenticated", "exp": int(time.time()) + 3600}
    return jwt.encode(claims, SECRET, algorithm="HS256")


def migrate_to_head(engine: Engine) -> None:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


@dataclass(frozen=True)
class Kit:
    """One approved concept with its three approved questions."""

    concept_id: uuid.UUID
    chapter: str
    name: str
    questions: dict[str, uuid.UUID]  # purpose -> question id


class LearnerStudent:
    """A signed-in student who accepted the policy, plus a way to call the service as them."""

    def __init__(self, client: TestClient, engine: Engine):
        self.client, self.engine = client, engine
        self.auth_user_id = f"auth-{uuid.uuid4()}"
        self.headers = {"Authorization": f"Bearer {token_for(self.auth_user_id)}"}
        self.id: uuid.UUID = ensure_student(engine, self.auth_user_id)

    def accept_policy(self) -> "LearnerStudent":
        version = self.client.get("/api/v1/consent", headers=self.headers).json()["policy"]["version"]
        reply = self.client.post("/api/v1/consent", headers=self.headers,
                                 json={"policy_version": version, "ai_processing_acknowledged": True})
        assert reply.status_code == 200, reply.text
        return self

    def get(self, path, **kw):
        return self.client.get(f"/api/v1{path}", headers=self.headers, **kw)

    @contextmanager
    def session(self):
        with student_session(self.engine, self.id) as s:
            yield s

    def attempt(self, kit: Kit, purpose: str, correct: bool, day: float = 0.0, *, confidence="fairly_sure",
                context="topic_test", attempt_id: uuid.UUID | None = None) -> AttemptIn:
        return AttemptIn(
            attempt_id=attempt_id or uuid.uuid4(), question_id=kit.questions[purpose], correct=correct,
            score=1.0 if correct else 0.0, response={"selected": ["a"]}, confidence=confidence,
            response_ms=4200, occurred_at=BASE + timedelta(days=day), context=context)


class World:
    def __init__(self, owner: Engine, app_engine: Engine, client: TestClient):
        self.owner, self.app_engine, self.client = owner, app_engine, client

    def student(self, consent: bool = True) -> LearnerStudent:
        s = LearnerStudent(self.client, self.app_engine)
        return s.accept_policy() if consent else s

    def concept(self, name="Chain Rule", chapter="differentiation", status="approved") -> Kit:
        cid = uuid.uuid4()
        approved_by = "reviewer" if status == "approved" else None
        questions = {}
        with self.owner.begin() as conn:
            conn.execute(text(
                "INSERT INTO concepts (id, slug, subject, chapter, name, difficulty, sources, status, approved_by) "
                "VALUES (:id, :slug, 'maths', :chapter, :name, 2, CAST('[{\"title\":\"NCERT\"}]' AS jsonb), "
                ":status, :by)"),
                {"id": cid, "slug": f"c-{cid}", "chapter": chapter, "name": name, "status": status, "by": approved_by})
            for purpose, kind, options in (("A", "mcq", OPTIONS4), ("B", "msq", OPTIONS5), ("C", "msq", OPTIONS5)):
                qid = uuid.uuid4()
                conn.execute(text(
                    "INSERT INTO questions (id, concept_id, purpose, kind, stem, options, version, status, approved_by) "
                    "VALUES (:id, :cid, :p, :k, 'stem', CAST(:o AS jsonb), 1, :status, :by)"),
                    {"id": qid, "cid": cid, "p": purpose, "k": kind, "o": options, "status": status, "by": approved_by})
                questions[purpose] = qid
        return Kit(cid, chapter, name, questions)

    def set_question_status(self, question_id: uuid.UUID, status: str) -> None:
        with self.owner.begin() as conn:
            conn.execute(text("UPDATE questions SET status = :s WHERE id = :q"), {"s": status, "q": question_id})

    def add_belief(self, student_id: uuid.UUID, kit: Kit, status: str, key: str = "multiply-inner") -> None:
        with self.owner.begin() as conn:
            conn.execute(text(
                "INSERT INTO misconceptions (student_id, concept_id, belief_key, belief, hypothesis, status, confidence) "
                "VALUES (:s, :c, :k, 'Forgets the inner derivative', 'May skip the inner derivative', :st, 0.6)"),
                {"s": student_id, "c": kit.concept_id, "k": key, "st": status})

    def set_belief_status(self, student_id: uuid.UUID, kit: Kit, status: str) -> None:
        with self.owner.begin() as conn:
            conn.execute(text("UPDATE misconceptions SET status = :st WHERE student_id = :s AND concept_id = :c"),
                         {"s": student_id, "c": kit.concept_id, "st": status})

    def mastery_rows(self, student_id: uuid.UUID) -> dict[uuid.UUID, tuple]:
        """Every mastery row of a student as seen by the owner (outside row-level security)."""
        with self.owner.begin() as conn:
            rows = conn.execute(text(
                "SELECT concept_id, mastery, evidence_count, state, misconception_passed, last_practised_at "
                "FROM mastery_states WHERE student_id = :s"), {"s": student_id})
            return {r[0]: tuple(r[1:]) for r in rows}

    def attempt_count(self, student_id: uuid.UUID) -> int:
        with self.owner.begin() as conn:
            return conn.execute(text("SELECT count(*) FROM attempts WHERE student_id = :s"), {"s": student_id}).scalar()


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


@pytest.fixture(scope="module")
def world(owner_engine, app_engine, client) -> World:
    return World(owner_engine, app_engine, client)
