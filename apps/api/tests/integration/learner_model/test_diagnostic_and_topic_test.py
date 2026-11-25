"""apply_diagnostic and apply_topic_test against the real database."""

import pytest
from sqlalchemy import text

from common.errors import ApiError
from core.schemas import ConceptState
from learner_model.read import concept_status
from learner_model.service import apply_diagnostic, apply_topic_test, record_attempt, refresh_concept


def _contexts(world, student_id):
    with world.owner.begin() as conn:
        return {r[0] for r in conn.execute(
            text("SELECT response->'_lm'->>'context' FROM attempts WHERE student_id = :s"), {"s": student_id})}


# --- diagnostic -------------------------------------------------------------------------------


def test_a_diagnostic_alone_gives_a_provisional_estimate(world):
    s, kits = world.student(), [world.concept(f"Prereq {i}") for i in range(3)]
    results = [s.attempt(kits[0], "A", True), s.attempt(kits[1], "A", False, confidence="certain"),
               s.attempt(kits[2], "A", True, confidence="guessing")]
    with s.session() as db:
        statuses = apply_diagnostic(db, s.id, results)

    assert [x.concept_id for x in statuses] == [k.concept_id for k in kits]
    for status in statuses:
        assert status.provisional is True
        assert status.evidence_count == 1
        assert status.estimate_confidence == "low"
        assert status.state == ConceptState.SHAKY  # never Understood from one diagnostic answer
        assert not status.carried_forward  # the topic test has not been taken
        assert "early estimate" in status.evidence_note
    assert statuses[0].mastery > statuses[1].mastery
    assert _contexts(world, s.id) == {"diagnostic"}
    assert len(world.mastery_rows(s.id)) == 3


def test_the_estimate_stops_being_provisional_after_the_topic_test(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        apply_diagnostic(db, s.id, [s.attempt(kit, "A", True, 0)])
        assert concept_status(db, s.id, kit.concept_id).provisional
        status = apply_topic_test(db, s.id, kit.concept_id, [
            s.attempt(kit, "A", True, 1), s.attempt(kit, "B", True, 1), s.attempt(kit, "C", True, 1)])
    assert status.evidence_count == 4
    assert status.provisional is False
    assert status.estimate_confidence == "medium"


def test_two_answers_on_a_concept_are_still_provisional(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        record_attempt(db, s.id, s.attempt(kit, "A", True, 0))
        status = record_attempt(db, s.id, s.attempt(kit, "B", True, 0))
    assert status.provisional is True


def test_diagnostic_is_idempotent_and_needs_answers(world):
    s, kit = world.student(), world.concept()
    results = [s.attempt(kit, "A", False)]
    with s.session() as db:
        first = apply_diagnostic(db, s.id, results)
    with s.session() as db:
        assert apply_diagnostic(db, s.id, results) == first
    assert world.attempt_count(s.id) == 1
    with pytest.raises(ApiError) as err:
        with s.session() as db:
            apply_diagnostic(db, s.id, [])
    assert err.value.status == 422


def test_diagnostic_ignores_the_context_the_caller_claims(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        apply_diagnostic(db, s.id, [s.attempt(kit, "A", True, context="topic_test")])
    assert _contexts(world, s.id) == {"diagnostic"}


# --- topic test -------------------------------------------------------------------------------


def test_chain_rule_story_three_wrong_of_four_is_shaky_and_carried_forward(world):
    """PRD 4.10: fail the Chain Rule, move on. The weakness is saved and carried forward."""
    s, chain_rule = world.student(), world.concept("Chain Rule", "differentiation")
    with s.session() as db:
        after_test = apply_topic_test(db, s.id, chain_rule.concept_id, [
            s.attempt(chain_rule, "A", False, 0, confidence="certain"),
            s.attempt(chain_rule, "B", False, 0, confidence="fairly_sure"),
            s.attempt(chain_rule, "C", False, 0, confidence="certain")])
        assert after_test.state == ConceptState.SHAKY and after_test.carried_forward
        status = record_attempt(db, s.id, s.attempt(chain_rule, "A", True, 1, context="review"))

    assert status.state == ConceptState.SHAKY
    assert status.evidence_count == 4 and status.wrong_count == 3
    assert status.carried_forward is True
    assert status.provisional is False
    assert status.evidence_note == "Based on 4 answers, 3 of them wrong."
    saved = world.mastery_rows(s.id)[chain_rule.concept_id]
    assert saved[1:3] == (4, "shaky") and saved[3] is False and saved[0] < 0.8


def test_a_passed_topic_test_gives_understood_then_solid_after_a_later_pass(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        for day in range(4):  # earlier correct work lifts mastery
            record_attempt(db, s.id, s.attempt(kit, "A", True, day, confidence="certain", context="review"))
        status = apply_topic_test(db, s.id, kit.concept_id, [
            s.attempt(kit, "A", True, 4), s.attempt(kit, "B", True, 4), s.attempt(kit, "C", True, 4)])
        assert status.state == ConceptState.UNDERSTOOD and status.mastery >= 0.8
        assert not status.carried_forward
        status = record_attempt(db, s.id, s.attempt(kit, "A", True, 5, context="review"))
        assert status.state == ConceptState.UNDERSTOOD  # only 1 day after C
        status = record_attempt(db, s.id, s.attempt(kit, "A", True, 6.5, context="review"))
        assert status.state == ConceptState.SOLID
    assert world.mastery_rows(s.id)[kit.concept_id][3] is True  # misconception_passed


def test_high_mastery_without_question_c_is_never_understood(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        for day in range(8):
            status = record_attempt(db, s.id, s.attempt(kit, "A", True, day, confidence="certain"))
        assert status.mastery >= 0.8
        assert status.state == ConceptState.SHAKY
        status = record_attempt(db, s.id, s.attempt(kit, "C", False, 9))
        assert status.state == ConceptState.SHAKY


def test_a_confirmed_belief_keeps_it_shaky_until_it_is_resolved(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        for day in range(4):
            record_attempt(db, s.id, s.attempt(kit, "A", True, day, confidence="certain", context="review"))
    world.add_belief(s.id, kit, "confirmed")
    with s.session() as db:
        status = apply_topic_test(db, s.id, kit.concept_id, [
            s.attempt(kit, "A", True, 4), s.attempt(kit, "B", True, 4), s.attempt(kit, "C", True, 4)])
        assert status.mastery >= 0.8 and status.state == ConceptState.SHAKY
    world.set_belief_status(s.id, kit, "resolved")
    with s.session() as db:
        assert refresh_concept(db, s.id, kit.concept_id).state == ConceptState.UNDERSTOOD


def test_topic_test_is_idempotent(world):
    s, kit = world.student(), world.concept()
    results = [s.attempt(kit, "A", False), s.attempt(kit, "B", True), s.attempt(kit, "C", False)]
    with s.session() as db:
        first = apply_topic_test(db, s.id, kit.concept_id, results)
    with s.session() as db:
        assert apply_topic_test(db, s.id, kit.concept_id, results) == first
    assert world.attempt_count(s.id) == 3


def test_topic_test_must_be_exactly_a_b_and_c_of_that_concept(world):
    s, kit, other = world.student(), world.concept(), world.concept()
    bad = {
        "missing C": [s.attempt(kit, "A", True), s.attempt(kit, "B", True)],
        "two As": [s.attempt(kit, "A", True), s.attempt(kit, "A", True), s.attempt(kit, "B", True)],
        "wrong concept": [s.attempt(kit, "A", True), s.attempt(kit, "B", True), s.attempt(other, "C", True)],
    }
    for name, results in bad.items():
        with pytest.raises(ApiError) as err:
            with s.session() as db:
                apply_topic_test(db, s.id, kit.concept_id, results)
        assert err.value.status == 422 and err.value.code == "invalid_topic_test", name
    assert world.attempt_count(s.id) == 0
