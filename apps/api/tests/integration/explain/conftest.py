"""Real Postgres (throwaway migrated database + app role), real signed JWTs, real FastAPI app.

The model side is either the real Gemini API (tests marked `gemini`) or a real local HTTP server that speaks the
Gemini wire format and records what it receives. Nothing of our own code is replaced.
"""

from __future__ import annotations

import json
import threading
import time
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import jwt
import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from common import auth
from common.errors import install_error_handlers
from db import config as dbconfig
from db.models import Concept, ConceptEdge, LessonBlock
from db.session import ensure_student
from events_audit import DbAiCallSink, DbCounterStore
from explain import DbExplanationCache, ExplainService, get_explain_service, router
from identity_consent.policy import POLICY_VERSION
from identity_consent.profile import record_consent
from llm import GeminiClient, LimitGate, Limits, LLMSettings, RetryPolicy

API_DIR = Path(__file__).resolve().parents[3]
SECRET = "test-secret-which-is-long-enough-for-hs256-use"
SALT = "test-anon-salt"


# ---- database ---------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def owner_engine() -> Iterator[Engine]:
    admin = create_engine(dbconfig.test_owner_url(), isolation_level="AUTOCOMMIT")
    name = f"studytwin_t_{uuid.uuid4().hex[:12]}"
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine = create_engine(make_url(dbconfig.test_owner_url()).set(database=name))
    with engine.begin() as conn:
        cfg = Config(str(API_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")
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


# ---- approved and unapproved content, seeded through the owner engine -------------------------

LESSON_TEXT = "The chain rule says $\\frac{dy}{dx} = f'(g(x)) g'(x)$ for nested functions."
SECOND_TEXT = "Differentiate the outer function, then multiply by the derivative of the inner function."
FORMULA_TEXT = "\\frac{d}{dx} f(g(x)) = f'(g(x)) \\cdot g'(x)"


@dataclass
class Content:
    concept_id: uuid.UUID
    prereq_id: uuid.UUID
    draft_concept_id: uuid.UUID
    text_block: uuid.UUID
    second_block: uuid.UUID
    formula_block: uuid.UUID
    diagram_block: uuid.UUID
    draft_block: uuid.UUID
    checks_block: uuid.UUID
    pulled_block: uuid.UUID
    in_draft_concept_block: uuid.UUID
    pii_block: uuid.UUID
    ids: dict = field(default_factory=dict)


def _concept(slug: str, name: str, status: str) -> Concept:
    return Concept(
        id=uuid.uuid4(), slug=f"{slug}-{uuid.uuid4().hex[:6]}", subject="maths", chapter="differentiation",
        name=name, difficulty=3, sources=[{"title": "NCERT Maths XII", "url": None, "note": "own words"}],
        status=status, approved_by="Reviewer" if status == "approved" else None,
    )


def _block(concept: Concept, position: int, kind: str, body: str, status: str) -> LessonBlock:
    return LessonBlock(
        id=uuid.uuid4(), concept_id=concept.id, position=position, kind=kind, body=body, version=1,
        status=status, approved_by="Reviewer" if status == "approved" else None,
    )


@pytest.fixture(scope="module")
def content(owner_engine: Engine) -> Content:
    concept = _concept("chain-rule", "Chain rule", "approved")
    prereq = _concept("derivative", "Derivative", "approved")
    draft_concept = _concept("draft-topic", "Draft topic", "draft")
    pii_concept = _concept("contact", "Contact", "approved")
    blocks = {
        "text": _block(concept, 100, "text", LESSON_TEXT, "approved"),
        "second": _block(concept, 200, "text", SECOND_TEXT, "approved"),
        "formula": _block(concept, 300, "formula", FORMULA_TEXT, "approved"),
        "diagram": _block(concept, 400, "diagram", json.dumps({"ref": "d1", "caption": "Nested boxes"}), "approved"),
        "draft": _block(concept, 500, "text", "A draft sentence that nobody approved.", "draft"),
        "checks": _block(concept, 600, "text", "Checked by code but not yet by a person.", "checks_passed"),
        "pulled": _block(concept, 700, "text", "A sentence that was pulled after a report.", "pulled"),
        "in_draft": _block(draft_concept, 100, "text", "Approved text under a draft concept.", "approved"),
        "pii": _block(pii_concept, 100, "text", "Ask the teacher at maths.teacher@example.com for help.", "approved"),
    }
    ids = {k: v.id for k, v in blocks.items()}
    concept_ids = (concept.id, prereq.id, draft_concept.id)
    with Session(owner_engine) as s, s.begin():
        s.add_all([concept, prereq, draft_concept, pii_concept])
        s.flush()
        s.add(ConceptEdge(concept_id=concept.id, prerequisite_id=prereq.id))
        s.add_all(blocks.values())
    b = ids
    return Content(
        concept_id=concept_ids[0], prereq_id=concept_ids[1], draft_concept_id=concept_ids[2],
        text_block=b["text"], second_block=b["second"], formula_block=b["formula"], diagram_block=b["diagram"],
        draft_block=b["draft"], checks_block=b["checks"], pulled_block=b["pulled"],
        in_draft_concept_block=b["in_draft"], pii_block=b["pii"],
    )


# ---- a real local HTTP server that speaks the Gemini wire format ------------------------------


class ModelServer:
    """Records every request. Replies with 200 and a numbered answer, so repeated calls differ."""

    def __init__(self) -> None:
        self.requests: list[dict] = []
        self.status = 200
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get("content-length", 0))
                body = json.loads(self.rfile.read(length) or b"{}")
                outer.requests.append({"path": self.path, "body": body})
                if outer.status != 200:
                    payload = {"error": {"code": outer.status, "message": "x", "status": "ERROR"}}
                else:
                    n = len(outer.requests)
                    payload = {
                        "candidates": [{"content": {"role": "model", "parts": [{"text": f"Answer {n}: outer, then inner."}]},
                                        "finishReason": "STOP"}],
                        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5},
                        "modelVersion": "local-test",
                    }
                data = json.dumps(payload).encode()
                self.send_response(outer.status)
                self.send_header("content-type", "application/json")
                self.send_header("content-length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *a):  # keep test output quiet
                pass

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self._server.server_address[1]}"
        threading.Thread(target=self._server.serve_forever, daemon=True).start()

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()

    @property
    def prompts(self) -> list[str]:
        """Everything sent as contents or system instruction, as one text per request."""
        return [json.dumps(r["body"]) for r in self.requests]


@pytest.fixture
def model_server() -> Iterator[ModelServer]:
    server = ModelServer()
    yield server
    server.close()


def unreachable_url() -> str:
    """A local port nothing listens on: a real connection refused."""
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    return f"http://127.0.0.1:{port}"


# ---- the service and the app ------------------------------------------------------------------


def make_service(app_engine: Engine, *, base_url: str | None = None, api_key: str = "local-test-key",
                 limits: Limits | None = None, client: GeminiClient | None = None) -> ExplainService:
    """A real service: real client, real gate on the real counter table, real DB cache."""
    if client is None and base_url is not None:
        settings = LLMSettings(api_key=api_key, base_url=base_url, timeout_seconds=5,
                               retry=RetryPolicy(attempts=1, base_delay=0.01))
        client = GeminiClient(settings, sink=DbAiCallSink(app_engine))
    gate = LimitGate(store=DbCounterStore(app_engine), limits=limits or Limits())
    return ExplainService(app_engine, client, gate, DbExplanationCache(app_engine), anon_salt=SALT)


@pytest.fixture
def make_client(monkeypatch, app_engine) -> Iterator[Callable[[ExplainService], TestClient]]:
    monkeypatch.setenv("SUPABASE_JWT_SECRET", SECRET)
    monkeypatch.setenv("APP_DATABASE_URL", app_engine.url.render_as_string(hide_password=False))
    auth.get_engine.cache_clear()
    opened: list[TestClient] = []

    def build(service: ExplainService) -> TestClient:
        app = FastAPI()
        install_error_handlers(app)
        app.include_router(router)
        app.dependency_overrides[get_explain_service] = lambda: service
        tc = TestClient(app)
        tc.service = service  # type: ignore[attr-defined]
        tc.__enter__()  # one event loop for the whole test, as under a real server
        opened.append(tc)
        return tc

    yield build
    for tc in opened:
        tc.__exit__(None, None, None)
    auth.get_engine.cache_clear()


class Student:
    def __init__(self, client: TestClient, engine: Engine, *, consent: bool = True):
        self.client, self.engine = client, engine
        self.auth_user_id = f"auth-{uuid.uuid4()}"
        claims = {"sub": self.auth_user_id, "aud": "authenticated", "exp": int(time.time()) + 3600}
        self.headers = {"Authorization": "Bearer " + jwt.encode(claims, SECRET, algorithm="HS256")}
        self.id = ensure_student(engine, self.auth_user_id)
        if consent:
            record_consent(engine, self.id, POLICY_VERSION, True)

    def explain(self, block_id, selection, mode="explain", level=None, **extra):
        body = {"block_id": str(block_id), "selection": selection, "mode": mode, **extra}
        if level:
            body["level"] = level
        return self.client.post("/api/v1/explain", headers=self.headers, json=body)


@pytest.fixture
def new_student(app_engine) -> Callable[..., Student]:
    return lambda client, consent=True: Student(client, app_engine, consent=consent)


def word(body: str, target: str) -> dict:
    i = body.index(target)
    return {"start": i, "end": i + len(target), "kind": "word"}
