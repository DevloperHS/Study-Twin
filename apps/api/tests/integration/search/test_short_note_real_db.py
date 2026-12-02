"""Session short note, notes kinds and auto-saved struggled questions, on the REAL Supabase database.

Nothing here is kept. The whole module runs inside ONE outer transaction on the real database that is
always rolled back at the end (and a rollback also undoes migrations 0014 and 0015 if the database is still
behind, so this can be run before the migration is applied for real). It never creates or drops a database.

Run it (from apps/api), taking the owner URL from the repo .env without printing it:

    $env:STUDYTWIN_REAL_DB_URL = (python -c "from dotenv import dotenv_values; print(dotenv_values('../../.env')['DATABASE_URL'])")
    .venv\\Scripts\\python -m pytest tests/integration/search/test_short_note_real_db.py -q -s

Without STUDYTWIN_REAL_DB_URL every test here is skipped. The real API app, real signed tokens, the real
app role (row-level security on) and real Postgres are used; the only fake is the dead-port embedder,
the same as the other search tests.

The chapter is picked at random from the ones the app has and printed, so a run does not always use the same one.
"""

from __future__ import annotations

import functools
import importlib.util
import json
import os
import random
import time
import uuid
from pathlib import Path
from types import SimpleNamespace

import jwt
import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

import db.session as db_session
from app import create_app
from common import auth
from content_topic.ids import block_uuid, concept_uuid
from db.base import Base
from db.session import ensure_student
from llm import InMemoryAICallSink, LimitGate, LLMSettings, RetryPolicy
from search import Embedder, get_embedder
from search import notes as notes_service

URL = os.environ.get("STUDYTWIN_REAL_DB_URL")
pytestmark = pytest.mark.skipif(not URL, reason="STUDYTWIN_REAL_DB_URL is not set (real Supabase, rolled back)")

API_DIR = Path(__file__).resolve().parents[3]
SECRET = "test-secret-which-is-long-enough-for-hs256-use"
OFFLINE = LLMSettings(api_key="not-a-real-key", base_url="http://127.0.0.1:1", timeout_seconds=1,
                      retry=RetryPolicy(attempts=1))
CHAPTERS = [("Physics", "electrostatics"), ("Physics", "magnetism"), ("Physics", "newtons-laws-of-motion"),
            ("Chemistry", "solid-state"), ("Maths", "three-dimensional-geometry")]


def token_for(auth_user_id: str) -> str:
    return jwt.encode({"sub": auth_user_id, "aud": "authenticated", "exp": int(time.time()) + 3600}, SECRET,
                      algorithm="HS256")


class Student:
    def __init__(self, client: TestClient, conn):
        self.client, self.conn = client, conn
        self.auth_user_id = f"auth-{uuid.uuid4()}"
        self.headers = {"Authorization": f"Bearer {token_for(self.auth_user_id)}"}
        policy = self.get("/consent").json()["policy"]
        done = self.post("/consent", {"policy_version": policy["version"], "ai_processing_acknowledged": True})
        assert done.status_code == 200, done.text

    def get(self, path, **kw): return self.client.get(f"/api/v1{path}", headers=self.headers, **kw)
    def post(self, path, json=None, **kw): return self.client.post(f"/api/v1{path}", headers=self.headers, json=json, **kw)
    def patch(self, path, json=None, **kw): return self.client.patch(f"/api/v1{path}", headers=self.headers, json=json, **kw)
    def delete(self, path, **kw): return self.client.delete(f"/api/v1{path}", headers=self.headers, **kw)

    @property
    def id(self) -> uuid.UUID: return ensure_student(self.conn, self.auth_user_id)

    def note(self, text_: str, kind: str = "explanation", **extra) -> dict:
        r = self.post("/notes", {"text": text_, "kind": kind, **extra})
        assert r.status_code == 201, r.text
        return r.json()

    def new_session(self) -> str:
        r = self.post("/sessions", {"goal": "short note check", "planned_minutes": 30})
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def act_as_me(self) -> uuid.UUID:
        """Direct SQL in this test shares one connection, so say whose rows row-level security should show."""
        sid = self.id
        self.conn.execute(text("SELECT set_config('app.student_id', :s, true)"), {"s": str(sid)})
        return sid

    def events(self, event_type: str) -> list[dict]:
        sid = self.act_as_me()
        rows = self.conn.execute(text("SELECT concept_id, session_id, details FROM learning_events "
                                      "WHERE student_id = :s AND type = :t ORDER BY id"), {"s": sid, "t": event_type})
        return [dict(r._mapping) for r in rows]


@pytest.fixture(scope="module")
def real():
    engine = create_engine(URL)
    conn = engine.connect()
    outer = conn.begin()
    mp = pytest.MonkeyPatch()
    try:
        version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar()
        assert version in ("0013", "0014", "0015"), f"unexpected alembic version {version}"
        if version != "0015":
            cfg = Config(str(API_DIR / "alembic.ini"))
            cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
            cfg.attributes["connection"] = conn
            command.upgrade(cfg, "0015")  # inside the outer transaction: undone by the rollback below
        ctx = MigrationContext.configure(conn, opts={"compare_type": True})
        if conn.execute(text("SELECT 1 FROM pg_proc WHERE proname = 'answer_key_for'")).scalar() is None:
            # Found on the real database: two migrations are both numbered 0009 and only one of them ran there, so
            # grading's answer_key_for() is missing. Apply its migration inside the rolled-back transaction so the
            # assessment tests below can run; the real database is not touched.
            print("[real db has no answer_key_for(): applying 0009_answer_keys_definer inside the rollback]")
            spec = importlib.util.spec_from_file_location("m0009", API_DIR / "db/migrations/versions/0009_answer_keys_definer.py")
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            with Operations.context(ctx):
                module.upgrade()
        diffs = [str(d) for d in compare_metadata(ctx, Base.metadata) if "saved_notes" in str(d) or "learning_events" in str(d)]

        subject, chapter = random.choice(CHAPTERS)
        print(f"\n[short-note real-db check] subject={subject} chapter={chapter} (random pick)")
        world = _seed(conn, subject, chapter)
        conn.execute(text("GRANT studytwin_app TO CURRENT_USER"))  # undone by the rollback; lets the owner act as the app role
        conn.execute(text("SET LOCAL ROLE studytwin_app"))  # from here on row-level security applies, as in production

        # Every service call opens its own Session on `conn`; a failed call must undo only itself, not the outer txn.
        mp.setattr(db_session, "Session", functools.partial(Session, join_transaction_mode="create_savepoint"))
        mp.setenv("SUPABASE_JWT_SECRET", SECRET)
        auth.get_engine.cache_clear()
        app = create_app()
        app.dependency_overrides[auth.get_engine] = lambda: conn
        app.dependency_overrides[get_embedder] = lambda: Embedder(OFFLINE, sink=InMemoryAICallSink(), gate=LimitGate())
        with TestClient(app) as client:
            yield SimpleNamespace(conn=conn, client=client, world=world, diffs=diffs, version=version,
                                  subject=subject, chapter=chapter, mp=mp)
    finally:
        mp.undo()
        auth.get_engine.cache_clear()
        outer.rollback()
        conn.close()
        engine.dispose()


def _seed(conn, subject: str, chapter: str) -> SimpleNamespace:
    """One approved concept (text + formula block) and one A/B/C question set with answer keys, chapter-wide."""
    w = SimpleNamespace(chapter=f"{chapter}-{uuid.uuid4().hex[:6]}", subject=subject, q={}, block={})
    w.concept = concept_uuid(f"sn-{uuid.uuid4().hex}")
    conn.execute(text("INSERT INTO concepts (id, slug, subject, chapter, name, difficulty, sources, status, approved_by) "
                      "VALUES (:i, :s, :sub, :ch, 'Short note concept', 2, '[\"src\"]'::jsonb, 'approved', 'tester')"),
                 {"i": w.concept, "s": f"sn-{uuid.uuid4().hex[:8]}", "sub": subject, "ch": w.chapter})
    for key, kind, body in (("text", "text", "Coulomb force acts between charges."), ("formula", "formula", "$F = kq_1q_2/r^2$")):
        w.block[key] = block_uuid(f"sn-{key}-{uuid.uuid4().hex}", 1)
        conn.execute(text("INSERT INTO lesson_blocks (id, concept_id, position, kind, body, status, approved_by) "
                          "VALUES (:i, :c, :p, :k, :b, 'approved', 'tester')"),
                     {"i": w.block[key], "c": w.concept, "p": 100 if key == "text" else 200, "k": kind, "b": body})
    for purpose, kind, opts, correct in (("A", "mcq", "abcd", ["a"]), ("B", "msq", "abcde", ["a", "b"]),
                                         ("C", "msq", "abcde", ["a", "c"])):
        qid = uuid.uuid4()
        stem = f"Stem {purpose} {uuid.uuid4().hex[:6]}: which statements are true?"
        conn.execute(text("INSERT INTO questions (id, concept_id, purpose, kind, stem, options, version, status, approved_by) "
                          "VALUES (:i, :c, :p, :k, :s, CAST(:o AS jsonb), 1, 'approved', 'tester')"),
                     {"i": qid, "c": w.concept, "p": purpose, "k": kind, "s": stem,
                      "o": json.dumps([{"id": o, "text": f"option {o}"} for o in opts])})
        conn.execute(text("INSERT INTO answer_keys (question_id, correct_option_ids, option_beliefs, numeric_key, explanation) "
                          "VALUES (:q, CAST(:c AS jsonb), CAST(:b AS jsonb), NULL, 'secret explanation')"),
                     {"q": qid, "c": json.dumps(correct),
                      "b": json.dumps({o: f"belief-{purpose}-{o}" for o in opts if o not in correct})})
        w.q[purpose] = SimpleNamespace(id=qid, stem=stem, correct=correct, wrong=[o for o in opts if o not in correct])
    return w


@pytest.fixture(scope="module")
def student(real) -> Student:
    return Student(real.client, real.conn)


@pytest.fixture(scope="module")
def other(real) -> Student:
    return Student(real.client, real.conn)


def test_migration_0014_matches_the_models(real):
    print(f"[db was at {real.version}; checked inside the rolled-back transaction]")
    assert real.diffs == [], real.diffs


def test_a_plain_explanation_from_a_formula_block_keeps_the_block_kind(real, student):
    n = student.note("Coulomb's law as a formula", source_block_id=str(real.world.block["formula"]))
    assert n["kind"] == "formula" and n["source"] == "manual" and n["status"] is None and n["ai_generated"] is False


def test_save_explanation_and_doubt_with_the_new_fields(real, student):
    ai = student.note("An AI explanation of Coulomb force.", source="tap", ai_generated=True,
                      source_block_id=str(real.world.block["text"]), concept_id=str(real.world.concept))
    assert (ai["kind"], ai["source"], ai["ai_generated"], ai["status"]) == ("explanation", "tap", True, None)
    d = student.note("Why does the force fall with r squared?", kind="doubt", source="pencil",
                     source_block_id=str(real.world.block["text"]))
    assert (d["kind"], d["source"], d["status"], d["ai_generated"]) == ("doubt", "pencil", "open", False)
    assert d["concept_id"] == str(real.world.concept)
    assert student.patch(f"/notes/{d['id']}", {"status": "resolved"}).json()["status"] == "resolved"
    assert student.patch(f"/notes/{d['id']}", {"status": "open"}).json()["status"] == "open"
    assert student.patch(f"/notes/{ai['id']}", {"status": "resolved"}).status_code == 422  # not a doubt or question


def test_bad_combinations_are_refused(real, student, other):
    assert student.post("/notes", {"text": "x", "kind": "explanation", "status": "open"}).status_code == 422
    assert student.post("/notes", {"text": "x", "kind": "question"}).status_code == 422  # needs question_id
    assert student.post("/notes", {"text": "x", "kind": "doubt", "question_id": str(real.world.q["A"].id)}).status_code == 422
    assert student.post("/notes", {"text": "x", "kind": "doubt", "session_id": str(uuid.uuid4())}).status_code == 422
    theirs = other.new_session()
    assert student.post("/notes", {"text": "x", "kind": "doubt", "session_id": theirs}).status_code == 422
    assert student.post("/notes", {"text": "x", "kind": "doubt", "source": "telepathy"}).status_code == 422
    assert student.patch("/notes/" + str(uuid.uuid4()), {"status": "open"}).status_code == 404


def test_marking_a_doubt_leaves_an_event_with_no_text(real, student):
    secret = "my-private-doubt-wording-zq81"
    student.note(secret, kind="doubt", source="tap")
    marked = student.events("doubt_marked")
    assert marked and all(set(e["details"]) == {"source"} for e in marked)
    stored = json.dumps([e["details"] for e in student.events("note_saved")] + [e["details"] for e in marked])
    assert secret not in stored


def test_another_student_cannot_see_the_notes(real, student, other):
    mine = student.note("Only mine.", kind="doubt")
    assert other.get(f"/notes/{mine['id']}").status_code == 404
    assert other.patch(f"/notes/{mine['id']}", {"status": "resolved"}).status_code == 404
    assert mine["id"] not in [n["id"] for n in other.get("/notes").json()["notes"]]


def test_notes_can_be_listed_by_kind_status_and_session(real, student):
    sid = student.new_session()
    a = student.note("in session doubt", kind="doubt", session_id=sid)
    student.note("in session explanation", session_id=sid)
    assert [n["id"] for n in student.get("/notes", params={"session_id": sid, "kind": "doubt"}).json()["notes"]] == [a["id"]]
    open_doubts = student.get("/notes", params={"kind": "doubt", "status": "open"}).json()["notes"]
    assert open_doubts and all(n["kind"] == "doubt" and n["status"] == "open" for n in open_doubts)


def test_there_is_a_cap_of_new_notes_a_day(real, other, monkeypatch):
    capper = Student(real.client, real.conn)
    monkeypatch.setattr(notes_service, "MAX_NOTES_PER_DAY", 3)
    for i in range(3):
        capper.note(f"note {i}")
    over = capper.post("/notes", {"text": "one too many", "kind": "explanation"})
    assert over.status_code == 429 and over.json()["error"]["code"] == "too_many_notes"
    assert other.post("/notes", {"text": "someone else is fine", "kind": "explanation"}).status_code == 201


def test_doubts_are_found_by_search(real, student):
    student.note("Why is the torque on a dipole zero when aligned?", kind="doubt")
    hits = student.get("/search", params={"q": "torque dipole"}).json()["results"]
    assert any(h["type"] == "note" for h in hits)


def test_short_note_digest_holds_exactly_that_sessions_things(real, student, other):
    sid, empty = student.new_session(), student.new_session()
    c = str(real.world.concept)
    opened = [{"type": "lesson_block_opened", "concept_id": c, "session_id": sid} for _ in range(3)]
    assert student.post("/events", {"idempotency_key": f"k-{uuid.uuid4()}", "events": opened}).status_code == 200
    student.note("AI explained the inverse-square law.", source="tap", ai_generated=True, session_id=sid, concept_id=c)
    student.note("Why r squared?", kind="doubt", source="pencil", session_id=sid, concept_id=c)
    student.note("A note from outside this session.", kind="doubt")
    sid_me = student.act_as_me()
    student.conn.execute(text("INSERT INTO mastery_states (student_id, concept_id, mastery, evidence_count, state) "
                              "VALUES (:s, :c, 0.3, 2, 'shaky')"), {"s": sid_me, "c": real.world.concept})
    student.conn.execute(text("INSERT INTO revision_plans (student_id, concept_id, due_from, due_until, priority, reason) "
                              "VALUES (:s, :c, now(), now() + interval '2 days', 1, 'You were shaky on this')"),
                         {"s": student.id, "c": real.world.concept})

    r = student.get(f"/sessions/{sid}/short-note")
    assert r.status_code == 200, r.text
    n = r.json()
    assert n["session_id"] == sid
    assert n["studied"] == [{"concept_id": c, "title": "Short note concept", "blocks_opened": 3}]
    assert [e["text"] for e in n["explained"]] == ["AI explained the inverse-square law."]
    assert n["explained"][0]["ai_generated"] is True and n["explained"][0]["saved"] is True
    assert [d["text"] for d in n["doubts"]] == ["Why r squared?"]  # not the doubt saved outside the session
    assert n["struggled_questions"] == []
    assert [w["title"] for w in n["weak_concepts"]] == ["Short note concept"]
    assert n["due_next"][0]["why"] == "You were shaky on this"

    md = student.get(f"/sessions/{sid}/short-note", params={"format": "markdown"})
    assert md.status_code == 200 and md.headers["content-type"].startswith("text/markdown")
    assert "## Open doubts" in md.text and "Why r squared?" in md.text and "AI explanation" in md.text

    nothing = student.get(f"/sessions/{empty}/short-note").json()
    assert nothing["studied"] == nothing["explained"] == nothing["doubts"] == nothing["struggled_questions"] == []
    assert nothing["weak_concepts"] == []  # nothing of this session touched a concept

    assert other.get(f"/sessions/{sid}/short-note").status_code == 404  # someone else's session
    assert other.get(f"/sessions/{uuid.uuid4()}/short-note").status_code == 404  # no such session: same answer

    made = student.events("short_note_generated")
    assert made and set(made[-1]["details"]) == {"minutes", "studied", "explained", "doubts", "struggled", "format"}
    assert "Why r squared?" not in json.dumps([m["details"] for m in made])


def _stem_or_none(student, qid):
    rows = student.get("/notes", params={"kind": "question"}).json()["notes"]
    return next((n for n in rows if n["question_id"] == str(qid)), None)


def test_a_skipped_diagnostic_question_is_saved_to_the_notes_by_itself(real, student):
    w = real.world
    sid = student.new_session()
    run = student.post("/assessment/diagnostics", {"chapter_id": w.chapter, "subject": w.subject})
    assert run.status_code == 201, run.text
    run = run.json()
    q = run["next_question"]
    skipped = student.post(f"/assessment/diagnostics/{run['id']}/skip", {"question_id": q["id"]})
    assert skipped.status_code == 200, skipped.text
    note = _stem_or_none(student, q["id"])
    assert note and note["status"] == "open" and note["source"] == "quiz" and note["session_id"] == sid
    assert note["text"] == q["stem"]
    assert "secret explanation" not in json.dumps(note) and "belief-" not in json.dumps(note)  # never the key


def test_wrong_twice_saves_and_a_later_right_answer_marks_it_solved(real, student):
    w = real.world
    student2 = Student(real.client, real.conn)

    def run_test(pick) -> None:
        r = student2.post("/assessment/tests", {"concept_ids": [str(w.concept)]})
        assert r.status_code in (200, 201), r.text
        run = r.json()
        for purpose in "ABC":
            q = w.q[purpose]
            ans = student2.post(f"/assessment/tests/{run['id']}/answers", {
                "question_id": str(q.id), "selected": pick(q), "confidence": "fairly_sure", "response_ms": 5000})
            assert ans.status_code == 200, ans.text
        assert student2.post(f"/assessment/tests/{run['id']}/finish", {}).status_code == 200

    run_test(lambda q: q.wrong[:1] if len(q.correct) == 1 else q.wrong)
    assert _stem_or_none(student2, w.q["A"].id) is None  # wrong once is not yet a struggle
    run_test(lambda q: q.wrong[:1] if len(q.correct) == 1 else q.wrong)
    for purpose in "ABC":  # wrong the second time: saved, open, once
        note = _stem_or_none(student2, w.q[purpose].id)
        assert note and note["status"] == "open" and note["text"] == w.q[purpose].stem
    assert len([n for n in student2.get("/notes", params={"kind": "question"}).json()["notes"]]) == 3
    run_test(lambda q: q.correct)
    for purpose in "ABC":
        assert _stem_or_none(student2, w.q[purpose].id)["status"] == "resolved"


def test_a_very_slow_answer_is_saved_even_when_right(real):
    w = real.world
    slow = Student(real.client, real.conn)
    run = slow.post("/assessment/tests", {"concept_ids": [str(w.concept)]}).json()
    q = w.q["A"]
    r = slow.post(f"/assessment/tests/{run['id']}/answers", {
        "question_id": str(q.id), "selected": q.correct, "confidence": "certain", "response_ms": 200_000})
    assert r.status_code == 200, r.text
    note = _stem_or_none(slow, q.id)
    assert note and note["status"] == "open"


def test_export_and_erase_cover_the_new_fields(real):
    gone = Student(real.client, real.conn)
    d = gone.note("A doubt that must be exported and erased.", kind="doubt", source="tap")
    exported = gone.get("/me/export").json()["tables"]["saved_notes"]
    row = next(r for r in exported if r["id"] == d["id"])
    assert {"kind", "source", "status", "ai_generated", "question_id", "session_id"} <= set(row)
    assert (row["kind"], row["source"], row["status"]) == ("doubt", "tap", "open")
    sid = gone.act_as_me()
    assert gone.delete("/me").status_code in (200, 204)
    real.conn.execute(text("SELECT set_config('app.student_id', :s, true)"), {"s": str(sid)})
    left = real.conn.execute(text("SELECT count(*) FROM saved_notes WHERE student_id = :s"), {"s": sid}).scalar()
    assert left == 0


def test_chapter_quiz_struggles_reach_the_short_note(real):
    """The chapter quiz is graded on the phone; a question missed twice, or answered very slowly, still lands in the notes."""
    from behaviour.chapters import CHAPTER_BOOKS

    chapter = random.choice(sorted(CHAPTER_BOOKS))
    print(f"[chapter quiz check] chapter={chapter} (random pick)")
    st = Student(real.client, real.conn)
    sid = st.new_session()

    def run(question_id: str, correct: bool, *, ms: int = 8000, stem: str | None = "Which statement about $F = kq/r^2$ is true?", key=None):
        answer = {"question_id": question_id, "tier": "normal", "correct": correct, "answer_ms": ms, "review_ms": 1000}
        if stem is not None:
            answer["stem"] = stem
        body = {"idempotency_key": key or f"run-{uuid.uuid4()}", "chapter_id": chapter, "served": 1, "finished": True,
                "total_ms": ms, "answers": [answer]}
        r = st.post("/behaviour/quiz-run", body)
        assert r.status_code == 200, r.text
        return r.json()

    def notes():
        return [n for n in st.get("/notes", params={"kind": "question"}).json()["notes"] if n["question_id"] is None]

    run("q-wrong-twice", False)
    assert notes() == []  # wrong once is not yet a struggle
    again = f"same-run-{uuid.uuid4()}"
    run("q-wrong-twice", False, key=again)
    assert run("q-wrong-twice", False, key=again)["duplicate"] is True  # a retried run counts once
    [note] = notes()
    assert note["status"] == "open" and note["source"] == "quiz" and note["session_id"] == sid
    assert note["text"] == "Which statement about $F = kq/r^2$ is true?"
    run("q-wrong-twice", True, stem=None)  # a later right answer: solved
    assert notes()[0]["status"] == "resolved"
    run("q-wrong-twice", False)  # missed again after being solved: still one note, open again
    assert [n["status"] for n in notes()] == ["open"]

    run("q-slow-but-right", True, ms=200_000, stem="A slow one: what is the SI unit of charge?")
    assert any(n["text"].startswith("A slow one") and n["status"] == "open" for n in notes())
    run("q-no-stem", False)
    run("q-no-stem", False, stem=None)  # no text was sent, so there is nothing to keep
    assert not any("q-no-stem" in json.dumps(n) for n in notes())

    short = st.get(f"/sessions/{sid}/short-note").json()
    assert {q["text"] for q in short["struggled_questions"]} >= {"Which statement about $F = kq/r^2$ is true?"}
    assert all(q["question_id"] is None for q in short["struggled_questions"])
