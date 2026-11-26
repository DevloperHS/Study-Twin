"""Personalisation through the real routes: learner model and misconception state in, plan out."""

import json
from pathlib import Path

import pytest
from sqlalchemy import text

START = {"h": 1.5}


def plan_of(person, ch):
    r = person.get(f"/visuals/blocks/{ch.block_id()}/plan")
    assert r.status_code == 200, r.text
    assert set(r.json()) == {"variant", "start", "pace", "steps_on", "reason"}
    return r.json()


def state_of(person, ch, short="one"):
    return person.get(f"/learner/concepts/{ch.concept_id(short)}").json()["state"]


def add_belief(owner, student_id, concept_id, key, status):
    with owner.begin() as conn:
        conn.execute(text(
            "INSERT INTO misconceptions (student_id, concept_id, belief_key, belief, hypothesis, status, confidence) "
            "VALUES (:s, :c, :k, 'Some wrong idea', 'May hold some wrong idea', :st, 0.6)"),
            {"s": student_id, "c": concept_id, "k": key, "st": status})


def test_a_student_with_no_history_gets_small_steps(make_chapter, person):
    ch = make_chapter()
    p = plan_of(person, ch)
    assert state_of(person, ch) == "not_seen"
    assert (p["variant"], p["pace"], p["steps_on"], p["start"]) == ("small_steps", "slow", True, None)
    assert "not practised" in p["reason"]


def test_a_shaky_concept_gets_steps_on_and_the_evidence_in_words(make_chapter, person):
    ch = make_chapter()
    person.answer(ch.question_id("one", "A"), correct=False, n=3)
    person.answer(ch.question_id("one", "A"), correct=True, n=1)
    assert state_of(person, ch) == "shaky"
    p = plan_of(person, ch)
    assert (p["variant"], p["pace"], p["steps_on"]) == ("small_steps", "slow", True)
    assert "3 wrong of 4" in p["reason"]


def test_a_solid_concept_gets_the_short_variant(make_chapter, person):
    ch = make_chapter()
    for purpose in "ABC":
        person.answer(ch.question_id("one", purpose), correct=True, n=2)
    for purpose in "ABC":  # a later review, more than two days after the misconception question was passed
        person.answer(ch.question_id("one", purpose), correct=True, day=5, context="review")
    assert state_of(person, ch) == "solid"
    p = plan_of(person, ch)
    assert (p["variant"], p["pace"], p["steps_on"], p["start"]) == ("short", "fast", False, None)
    assert "0 wrong of 9" in p["reason"]


@pytest.mark.parametrize("status", ["confirmed", "hypothesis"])
def test_an_active_wrong_belief_starts_from_the_block_listed_case(make_chapter, person, owner_engine, status):
    ch = make_chapter(start=START)
    add_belief(owner_engine, person.id, ch.concept_id("one"), ch.belief_id("one"), status)
    p = plan_of(person, ch)
    assert p["start"] == START and "may" in p["reason"]
    assert ch.belief_id("one") not in json.dumps(p) and "misconception" not in p["reason"].lower()


@pytest.mark.parametrize("status", ["resolved", "challenged"])
def test_a_resolved_or_challenged_belief_does_not_steer_the_start(make_chapter, person, owner_engine, status):
    ch = make_chapter(start=START)
    add_belief(owner_engine, person.id, ch.concept_id("one"), ch.belief_id("one"), status)
    assert plan_of(person, ch)["start"] is None


def test_another_students_belief_never_leaks_into_my_plan(make_chapter, person, other_person, owner_engine):
    ch = make_chapter(start=START)
    add_belief(owner_engine, other_person.id, ch.concept_id("one"), ch.belief_id("one"), "confirmed")
    assert plan_of(person, ch)["start"] is None and plan_of(other_person, ch)["start"] == START


def test_a_belief_of_another_concept_changes_nothing(make_chapter, person, owner_engine):
    ch = make_chapter(start=START)
    add_belief(owner_engine, person.id, ch.concept_id("two"), ch.belief_id("one"), "confirmed")
    assert plan_of(person, ch)["start"] is None


def test_the_widget_schema_start_cases_are_used_when_the_block_lists_none(make_chapter, person, owner_engine,
                                                                          widget_dir):
    ch = make_chapter()  # no belief_starts in the block
    key = ch.belief_id("one")
    schema_path = widget_dir / "maths.tangent-explorer.params.schema.json"
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema["start_cases"] = {key: {"h": 2.0}}
    schema_path.write_text(json.dumps(schema), encoding="utf-8")
    add_belief(owner_engine, person.id, ch.concept_id("one"), key, "confirmed")
    assert plan_of(person, ch)["start"] == {"h": 2.0}


def test_the_block_start_beats_the_schema_start(make_chapter, person, owner_engine, widget_dir):
    ch = make_chapter(start=START)
    key = ch.belief_id("one")
    schema_path = widget_dir / "maths.tangent-explorer.params.schema.json"
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema["start_cases"] = {key: {"h": 2.0}}
    schema_path.write_text(json.dumps(schema), encoding="utf-8")
    add_belief(owner_engine, person.id, ch.concept_id("one"), key, "confirmed")
    assert plan_of(person, ch)["start"] == START


def test_the_plan_is_computed_without_any_ai_call(make_chapter, person, owner_engine):
    ch = make_chapter()
    with owner_engine.begin() as conn:
        before = conn.execute(text("SELECT count(*) FROM ai_calls")).scalar()
    plan_of(person, ch)
    with owner_engine.begin() as conn:
        assert conn.execute(text("SELECT count(*) FROM ai_calls")).scalar() == before
    import visuals.router as r
    import visuals.store as s
    for mod in (r, s):
        source = Path(mod.__file__).read_text(encoding="utf-8")
        assert "llm" not in source and "gemini" not in source.lower()
