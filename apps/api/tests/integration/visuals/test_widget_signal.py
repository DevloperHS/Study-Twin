"""widget_interacted is a learning signal only: it is stored, and nothing else about the student changes."""

import uuid

from sqlalchemy import text

from tests.integration.visuals.test_plan_api import add_belief, plan_of, state_of


def snapshot(owner, student_id):
    """Everything a score or a state could live in, as the owner sees it."""
    with owner.begin() as conn:
        def rows(sql):
            return conn.execute(text(sql), {"s": student_id}).all()

        return {
            "mastery": rows("SELECT concept_id, mastery, evidence_count, state, misconception_passed "
                            "FROM mastery_states WHERE student_id = :s ORDER BY concept_id"),
            "attempts": rows("SELECT id, is_correct FROM attempts WHERE student_id = :s ORDER BY id"),
            "beliefs": rows("SELECT id, status, confidence FROM misconceptions WHERE student_id = :s ORDER BY id"),
        }


def send(person, details, key=None):
    event = {"type": "widget_interacted", "details": details}
    return person.post("/events", json={"idempotency_key": key or f"k-{uuid.uuid4()}", "events": [event]})


def test_the_signal_is_stored_and_changes_no_score_or_state(make_chapter, person, owner_engine):
    ch = make_chapter(start={"h": 1.5})
    person.answer(ch.question_id("one", "A"), correct=False, n=2)
    add_belief(owner_engine, person.id, ch.concept_id("one"), ch.belief_id("one"), "hypothesis")
    before, state, plan = snapshot(owner_engine, person.id), state_of(person, ch), plan_of(person, ch)

    details = {"widget": "maths.tangent-explorer", "block_id": "fx.one.i1", "action": "stepped", "count": 40}
    for action in ("changed_param", "stepped", "rotated", "reset", "finished"):
        r = send(person, {**details, "action": action})
        assert r.status_code == 200 and r.json()["accepted"] == 1

    assert snapshot(owner_engine, person.id) == before
    assert state_of(person, ch) == state and plan_of(person, ch) == plan
    with owner_engine.begin() as conn:
        n = conn.execute(text("SELECT count(*) FROM learning_events WHERE student_id = :s AND "
                              "type = 'widget_interacted'"), {"s": person.id}).scalar()
    assert n == 5
    stored = person.get("/events").json()["events"]
    assert {e["details"]["action"] for e in stored if e["type"] == "widget_interacted"} >= {"stepped", "finished"}


def test_a_bad_signal_is_refused(person):
    good = {"widget": "maths.tangent-explorer", "block_id": "b1", "action": "stepped", "count": 1}
    assert send(person, {**good, "action": "run_code"}).status_code == 422
    assert send(person, {**good, "count": -1}).status_code == 422
    assert send(person, {"widget": "x"}).status_code == 422
    assert send(person, {**good, "widget": "<script>"}).status_code == 422


def test_signals_never_become_attempts_or_a_state_on_their_own(make_chapter, person, owner_engine):
    ch = make_chapter()
    send(person, {"widget": "maths.tangent-explorer", "block_id": "b1", "action": "finished", "count": 99})
    assert state_of(person, ch) == "not_seen"
    snap = snapshot(owner_engine, person.id)
    assert snap["mastery"] == [] and snap["attempts"] == []
