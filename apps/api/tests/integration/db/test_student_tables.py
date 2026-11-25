import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.integration.db.test_content_tables import new_concept, new_question


def new_student(conn, **over) -> uuid.UUID:
    sid = uuid.uuid4()
    conn.execute(text("INSERT INTO students (id, auth_user_id, age_band) VALUES (:id, :auth, :age)"),
                 {"id": sid, "auth": f"auth-{sid}", "age": "16_17", **over})
    return sid


def run(migrated, sql: str, **params):
    with migrated.begin() as conn:
        conn.execute(text(sql), params)


def must_fail(migrated, sql: str, **params):
    with pytest.raises(IntegrityError):
        run(migrated, sql, **params)


@pytest.fixture
def ctx(migrated):
    with migrated.begin() as conn:
        return {"student": new_student(conn), "other": new_student(conn),
                "concept": new_concept(conn), "question": new_question(conn, new_concept(conn))}


def test_students(migrated):
    with migrated.begin() as conn:
        new_student(conn, auth="same")
    must_fail(migrated, "INSERT INTO students (auth_user_id) VALUES ('same')")
    must_fail(migrated, "INSERT INTO students (auth_user_id, age_band) VALUES ('x', 'toddler')")
    run(migrated, "INSERT INTO students (auth_user_id) VALUES ('no-age-yet')")


MASTERY = ("INSERT INTO mastery_states (student_id, concept_id, mastery, evidence_count, state, misconception_passed) "
           "VALUES (:s, :c, :m, :e, :st, :p)")


@pytest.mark.parametrize("mastery", [-0.01, 1.01])
def test_mastery_stays_in_unit_range(migrated, ctx, mastery):
    must_fail(migrated, MASTERY, s=ctx["student"], c=ctx["concept"], m=mastery, e=1, st="shaky", p=False)


@pytest.mark.parametrize("mastery", [0.0, 0.5, 1.0])
def test_mastery_bounds_accepted(migrated, ctx, mastery):
    run(migrated, MASTERY, s=ctx["student"], c=ctx["concept"], m=mastery, e=1, st="shaky", p=False)


def test_mastery_state_rules(migrated, ctx):
    s, c = ctx["student"], ctx["concept"]
    must_fail(migrated, MASTERY, s=s, c=c, m=0.5, e=1, st="mastered", p=False)
    must_fail(migrated, MASTERY, s=s, c=c, m=0.9, e=3, st="understood", p=False)  # misconception not passed
    must_fail(migrated, MASTERY, s=s, c=c, m=0.79, e=3, st="understood", p=True)   # below 0.8
    must_fail(migrated, MASTERY, s=s, c=c, m=0.79, e=3, st="solid", p=True)
    must_fail(migrated, MASTERY, s=s, c=c, m=0.0, e=2, st="not_seen", p=False)     # not_seen means no evidence
    must_fail(migrated, MASTERY, s=s, c=c, m=0.5, e=-1, st="shaky", p=False)
    run(migrated, MASTERY, s=s, c=c, m=0.8, e=3, st="understood", p=True)
    must_fail(migrated, MASTERY, s=s, c=c, m=0.8, e=3, st="understood", p=True)    # one row per concept


ATTEMPT = ("INSERT INTO attempts (student_id, question_id, question_version, session_id, response, is_correct, "
           "score, response_ms, confidence, hints_used) "
           "VALUES (:s, :q, 1, :sess, '{\"selected\":[\"a\"]}', true, :score, :ms, :conf, :hints)")


def attempt(migrated, ctx, session=None, score=1.0, ms=1200, conf="certain", hints=0):
    run(migrated, ATTEMPT, s=ctx["student"], q=ctx["question"], sess=session, score=score, ms=ms, conf=conf,
        hints=hints)


def test_attempt_checks(migrated, ctx):
    attempt(migrated, ctx)
    attempt(migrated, ctx, score=0.0, conf="guessing")
    for bad in ({"score": 1.2}, {"score": -0.1}, {"ms": -1}, {"conf": "sure"}, {"hints": -1}):
        with pytest.raises(IntegrityError):
            attempt(migrated, ctx, **bad)


def test_attempt_cannot_use_another_students_session(migrated, ctx):
    with migrated.begin() as conn:
        sid = conn.execute(text(
            "INSERT INTO study_sessions (student_id, goal) VALUES (:s, 'g') RETURNING id"),
            {"s": ctx["other"]}).scalar()
    with pytest.raises(IntegrityError):
        attempt(migrated, ctx, session=sid)


def test_study_sessions(migrated, ctx):
    ins = "INSERT INTO study_sessions (student_id, planned_minutes, status) VALUES (:s, :m, :st)"
    run(migrated, ins, s=ctx["student"], m=60, st="active")
    run(migrated, ins, s=ctx["student"], m=1, st="interrupted")
    for m, st in [(0, "active"), (61, "active"), (30, "running")]:
        must_fail(migrated, ins, s=ctx["student"], m=m, st=st)


def test_misconceptions(migrated, ctx):
    ins = ("INSERT INTO misconceptions (student_id, concept_id, belief_key, belief, hypothesis, confidence, status) "
           "VALUES (:s, :c, :k, 'b', 'h', :conf, :st)")
    base = {"s": ctx["student"], "c": ctx["concept"], "conf": 0.4, "st": "hypothesis"}
    run(migrated, ins, k="k1", **base)
    must_fail(migrated, ins, k="k1", **base)
    must_fail(migrated, ins, k="k2", **{**base, "conf": 1.1})
    must_fail(migrated, ins, k="k3", **{**base, "st": "diagnosed"})
    for st in ("confirmed", "resolved", "challenged"):
        run(migrated, ins, k=f"ok-{st}", **{**base, "st": st})


def test_revision_plans(migrated, ctx):
    ins = ("INSERT INTO revision_plans (student_id, concept_id, due_from, due_until, priority, reason, status) "
           "VALUES (:s, :c, now(), now() + :span * interval '1 day', 1, 'weak', :st)")
    base = {"s": ctx["student"], "c": ctx["concept"]}
    run(migrated, ins, span=2, st="pending", **base)
    must_fail(migrated, ins, span=2, st="pending", **base)    # one pending plan per concept
    run(migrated, ins, span=2, st="done", **base)
    run(migrated, ins, span=2, st="done", **base)             # history may repeat
    must_fail(migrated, ins, span=-1, st="done", **base)      # window ends before it starts
    must_fail(migrated, ins, span=2, st="later", **base)


def test_reports(migrated, ctx):
    ins = "INSERT INTO reports (student_id, target_type, target_id, message, status) VALUES (:s, :t, :id, :m, :st)"
    base = {"s": ctx["student"], "t": "question", "id": ctx["question"], "m": "wrong key", "st": "open"}
    run(migrated, ins, **base)
    run(migrated, ins, **{**base, "t": "other", "id": None})
    must_fail(migrated, ins, **{**base, "t": "student"})
    must_fail(migrated, ins, **{**base, "m": ""})
    must_fail(migrated, ins, **{**base, "m": "x" * 2001})
    must_fail(migrated, ins, **{**base, "st": "ignored"})


def test_ai_calls_have_no_personal_data_and_valid_numbers(migrated):
    with migrated.connect() as conn:
        cols = set(conn.execute(text(
            "SELECT column_name FROM information_schema.columns WHERE table_name='ai_calls'")).scalars())
    assert cols == {"id", "occurred_at", "model", "model_version", "purpose", "input_tokens", "output_tokens",
                    "cost_usd", "cache_hit", "ok", "latency_ms"}
    ins = "INSERT INTO ai_calls (model, purpose, input_tokens, output_tokens, cost_usd) VALUES ('m', 'explain', :i, :o, :c)"
    run(migrated, ins, i=10, o=20, c=0.0)
    for i, o, c in [(-1, 0, 0), (0, -1, 0), (0, 0, -0.1)]:
        must_fail(migrated, ins, i=i, o=o, c=c)


def test_deleting_a_student_removes_their_rows(migrated, ctx):
    with migrated.begin() as conn:
        sid = new_student(conn)
        conn.execute(text(MASTERY), {"s": sid, "c": ctx["concept"], "m": 0.5, "e": 1, "st": "shaky", "p": False})
        conn.execute(text(ATTEMPT), {"s": sid, "q": ctx["question"], "sess": None, "score": 1, "ms": 1,
                                     "conf": "certain", "hints": 0})
    with migrated.begin() as conn:
        conn.execute(text("DELETE FROM students WHERE id=:s"), {"s": sid})
        for table in ("mastery_states", "attempts"):
            assert conn.execute(text(f"SELECT count(*) FROM {table} WHERE student_id=:s"), {"s": sid}).scalar() == 0
