"""Real everything: a throwaway migrated Postgres database, the app role, signed JWTs, the real app.

The embedder is a real `Embedder`. By default it points at a port nobody listens on (a real failure
path, no network). Tests marked `gemini` switch to the real Gemini API with the key from the repo `.env`.
"""

import dataclasses
import itertools
import json
import os
import time
import uuid
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace

import jwt
import pytest
from alembic import command
from alembic.config import Config
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app import create_app
from common import auth
from content_topic.ids import block_uuid, chapter_uuid, concept_uuid, question_uuid
from db import config as dbconfig
from db.models import Attempt, Concept, LessonBlock, Misconception, Question
from db.session import ensure_student
from identity_consent.deps import require_consent
from llm import InMemoryAICallSink, LimitGate, LLMSettings, RetryPolicy
from search import Embedder, get_embedder, router

API_DIR = Path(__file__).resolve().parents[3]
SECRET = "test-secret-which-is-long-enough-for-hs256-use"

OFFLINE = LLMSettings(
    api_key="not-a-real-key", base_url="http://127.0.0.1:1", timeout_seconds=1, retry=RetryPolicy(attempts=1)
)


def token_for(auth_user_id: str) -> str:
    claims = {"sub": auth_user_id, "aud": "authenticated", "exp": int(time.time()) + 3600}
    return jwt.encode(claims, SECRET, algorithm="HS256")


def migrate_to_head(engine: Engine) -> None:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


def gemini_key() -> str | None:
    """The key from the environment or the nearest `.env` above this repo checkout. Never printed."""
    if os.environ.get("GEMINI_API_KEY"):
        return os.environ["GEMINI_API_KEY"]
    for folder in API_DIR.parents:
        env = folder / ".env"
        if env.is_file():
            for line in env.read_text(encoding="utf-8").splitlines():
                name, _, value = line.partition("=")
                if name.strip() == "GEMINI_API_KEY" and value.strip():
                    return value.strip().strip("\"'")
    return None


GEMINI_KEY = gemini_key()


class GeminiCalls:
    """Counts the real embedding calls the tests make (the AI call log of the Embedder's sink)."""

    total = 0


def pytest_terminal_summary(terminalreporter):
    if GeminiCalls.total:
        terminalreporter.write_line(f"search: {GeminiCalls.total} real Gemini embedding call(s) made")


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
def embedders() -> dict:
    """The embedder the app uses right now. Tests swap it with `use_embedder`."""
    return {"current": Embedder(OFFLINE, gate=LimitGate())}


@pytest.fixture(scope="module")
def client(owner_engine: Engine, embedders: dict) -> Iterator[TestClient]:
    mp = pytest.MonkeyPatch()
    mp.setenv("SUPABASE_JWT_SECRET", SECRET)
    mp.setenv("APP_DATABASE_URL", dbconfig.app_url(owner_engine.url).render_as_string(hide_password=False))
    auth.get_engine.cache_clear()
    app = create_app()  # includes the real consent routes
    app.include_router(router, dependencies=[Depends(require_consent)])
    app.dependency_overrides[get_embedder] = lambda: embedders["current"]
    with TestClient(app) as test_client:  # one event loop for every request
        yield test_client
    auth.get_engine.cache_clear()
    mp.undo()


@pytest.fixture(autouse=True)
def offline_sink(embedders: dict) -> InMemoryAICallSink:
    """Logs every call the (dead-port) embedder tries to make: an empty log means nothing was sent."""
    sink = InMemoryAICallSink()
    embedders["current"] = Embedder(OFFLINE, sink=sink, gate=LimitGate())
    return sink


@pytest.fixture
def gemini(embedders: dict) -> Iterator[SimpleNamespace]:
    """The real Gemini embedding model. `gemini.use()` points the app at it; `gemini.sink` logs each real call."""
    if not GEMINI_KEY:
        pytest.skip("GEMINI_API_KEY is not set")
    sink = InMemoryAICallSink()
    settings = dataclasses.replace(
        LLMSettings.from_env({**os.environ, "GEMINI_API_KEY": GEMINI_KEY}),
        retry=RetryPolicy(attempts=2, base_delay=8), timeout_seconds=30,
    )
    embedder = Embedder(settings, sink=sink, gate=LimitGate())
    yield SimpleNamespace(embedder=embedder, sink=sink, use=lambda: embedders.update(current=embedder))
    GeminiCalls.total += len(sink.records)


class Student:
    """A signed-in student with consent: a real token, helpers that call the real API."""

    def __init__(self, client: TestClient, engine: Engine):
        self.client, self.engine = client, engine
        self.auth_user_id = f"auth-{uuid.uuid4()}"
        self.headers = {"Authorization": f"Bearer {token_for(self.auth_user_id)}"}
        self.consent()

    def consent(self) -> None:
        policy = self.get("/consent").json()["policy"]
        accepted = self.post("/consent", {"policy_version": policy["version"], "ai_processing_acknowledged": True})
        assert accepted.status_code == 200, accepted.text

    def get(self, path, **kw):
        return self.client.get(f"/api/v1{path}", headers=self.headers, **kw)

    def post(self, path, json=None, **kw):
        return self.client.post(f"/api/v1{path}", headers=self.headers, json=json, **kw)

    def patch(self, path, json=None, **kw):
        return self.client.patch(f"/api/v1{path}", headers=self.headers, json=json, **kw)

    def delete(self, path, **kw):
        return self.client.delete(f"/api/v1{path}", headers=self.headers, **kw)

    @property
    def id(self) -> uuid.UUID:
        return ensure_student(self.engine, self.auth_user_id)

    def save_note(self, text_: str, **extra) -> dict:
        r = self.post("/notes", {"text": text_, "kind": "explanation", **extra})
        assert r.status_code == 201, r.text
        return r.json()

    def search(self, q: str, **params) -> dict:
        r = self.get("/search", params={"q": q, **params})
        assert r.status_code == 200, r.text
        return r.json()


@pytest.fixture
def make_token():
    return token_for


@pytest.fixture
def student(client, app_engine) -> Student:
    return Student(client, app_engine)


@pytest.fixture
def other_student(client, app_engine) -> Student:
    return Student(client, app_engine)


# --- approved content the tests search over ---------------------------------------------------

LESSONS = {
    "slope": ("Maths", "differentiation", "Derivative as slope", [
        ("text", "The derivative of a function at a point is the slope of the tangent line to its graph."),
        ("formula", "$f'(x) = \\lim_{h \\to 0} \\frac{f(x+h)-f(x)}{h}$"),
    ]),
    "chain": ("Maths", "differentiation", "Chain rule", [
        ("text", "To differentiate a composite function, multiply the derivative of the outer function "
                 "by the derivative of the inner function."),
    ]),
    "velocity": ("Physics", "motion", "Velocity", [
        ("text", "Velocity is the rate of change of displacement with time."),
    ]),
    "secret": ("Maths", "differentiation", "Hidden draft topic", [
        ("text", "Zebra crossing facts that no student may see."),
    ]),
}
CHAPTER_TITLES = {("Maths", "differentiation"): "Differentiation", ("Physics", "motion"): "Motion in a straight line"}


def _overview(subject: str, chapter: str) -> str:
    return json.dumps({
        "chapter_id": str(chapter_uuid(subject, chapter)), "subject": subject, "chapter": chapter,
        "title": CHAPTER_TITLES[(subject, chapter)], "covers": "x", "why_it_matters": "y", "leads_to": "z",
    })


@pytest.fixture(scope="module")
def content(owner_engine: Engine) -> SimpleNamespace:
    """Approved concepts and lesson blocks (plus one draft concept nobody may see), via the owner role."""
    ids = SimpleNamespace(concept={}, block={}, chapter={})
    with Session(owner_engine) as s, s.begin():
        first_of_chapter: set[tuple[str, str]] = set()
        for key, (subject, chapter, name, blocks) in LESSONS.items():
            status = "draft" if key == "secret" else "approved"
            ok = {"approved_by": "reviewer", "approved_at": text("now()")} if status == "approved" else {}
            cid = concept_uuid(key)
            s.add(Concept(id=cid, slug=key, subject=subject, chapter=chapter, name=name, status=status,
                          sources=[{"title": "NCERT"}], **ok))
            s.flush()
            ids.concept[key] = cid
            ids.chapter[key] = chapter_uuid(subject, chapter)
            if status == "approved" and (subject, chapter) not in first_of_chapter:
                first_of_chapter.add((subject, chapter))
                s.add(LessonBlock(id=block_uuid(f"{key}-overview", 1), concept_id=cid, position=0,
                                  kind="chapter_overview", body=_overview(subject, chapter),
                                  status="approved", approved_by="reviewer"))
            for n, (kind, body) in enumerate(blocks, start=1):
                bid = block_uuid(f"{key}-{n}", 1)
                s.add(LessonBlock(id=bid, concept_id=cid, position=n * 100, kind=kind, body=body,
                                  status=status, **({"approved_by": "reviewer"} if ok else {})))
                ids.block[(key, n)] = bid
    return ids


_question_versions = itertools.count(1)


def seed_mistake(engine: Engine, student_id: uuid.UUID, content: SimpleNamespace, *, stem: str, belief: str,
                 hypothesis: str, concept: str = "slope", attempts: int = 1) -> None:
    """`attempts` wrong attempts on one approved question, and one named misconception, for `student_id`."""
    version = next(_question_versions)  # a concept holds one question per (purpose, version)
    qid = question_uuid("seeded-question", version)
    with Session(engine) as s, s.begin():
        s.add(Question(id=qid, concept_id=content.concept[concept], purpose="A", kind="mcq", stem=stem, version=version,
                       options=[{"id": k, "text": f"option {k}"} for k in "abcd"], status="approved",
                       approved_by="reviewer"))
        s.flush()
        s.add_all(Attempt(student_id=student_id, question_id=qid, question_version=version,
                          response={"chosen": ["b"]}, is_correct=False, score=0) for _ in range(attempts))
        s.add(Misconception(student_id=student_id, concept_id=content.concept[concept],
                            belief_key=f"b-{uuid.uuid4().hex[:6]}", belief=belief, hypothesis=hypothesis))
