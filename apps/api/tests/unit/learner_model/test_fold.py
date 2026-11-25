"""The pure fold: attempts and beliefs in, mastery and state out. Uses core for every rule."""

from datetime import UTC, datetime, timedelta

from hypothesis import given
from hypothesis import strategies as st

from core.bkt import bkt_update, initial_mastery
from core.schemas import BeliefRecord, BeliefStatus, ConceptState, Confidence
from learner_model.fold import AttemptFact, fold_attempts

T0 = datetime(2026, 1, 1, 9, 0, tzinfo=UTC)


def fact(purpose="A", correct=True, days=0.0, confidence=Confidence.FAIRLY_SURE, context="topic_test"):
    return AttemptFact(purpose=purpose, correct=correct, confidence=confidence,
                       at=T0 + timedelta(days=days), context=context)


def test_no_attempts_means_not_seen():
    folded = fold_attempts([], [])
    assert folded.state == ConceptState.NOT_SEEN
    assert folded.evidence_count == 0
    assert folded.mastery is None
    assert folded.last_practised is None


def test_mastery_is_core_bkt_applied_in_order():
    attempts = [fact("A", True), fact("B", False, confidence=Confidence.CERTAIN), fact("C", True)]
    expected = initial_mastery()
    for a in attempts:
        expected = bkt_update(expected, a.correct, confidence=a.confidence)
    folded = fold_attempts(attempts, [])
    assert folded.mastery == expected
    assert folded.evidence_count == 3
    assert folded.last_practised == attempts[-1].at


def test_certain_wrong_pulls_mastery_lower_than_guessing_wrong():
    certain = fold_attempts([fact("A", False, confidence=Confidence.CERTAIN)], [])
    guess = fold_attempts([fact("A", False, confidence=Confidence.GUESSING)], [])
    assert certain.mastery < guess.mastery


def test_understood_needs_high_mastery_and_c_passed():
    many_right = [fact("A", True, i) for i in range(6)]
    assert fold_attempts(many_right, []).state == ConceptState.SHAKY  # C never passed
    assert not fold_attempts(many_right, []).c_passed
    folded = fold_attempts(many_right + [fact("C", True, 6)], [])
    assert folded.state == ConceptState.UNDERSTOOD
    assert folded.c_passed and folded.c_passed_at == T0 + timedelta(days=6)


def test_solid_needs_a_pass_two_days_after_c():
    base = [fact("A", True, i) for i in range(6)] + [fact("C", True, 6)]
    assert fold_attempts(base + [fact("A", True, 7.5)], []).state == ConceptState.UNDERSTOOD
    assert fold_attempts(base + [fact("A", True, 8.0)], []).state == ConceptState.SOLID


def test_failed_c_resets_the_run_and_a_new_pass_starts_a_new_one():
    attempts = [fact("A", True, i) for i in range(6)] + [
        fact("C", True, 6), fact("C", False, 7), fact("C", True, 9)]
    assert fold_attempts(attempts, []).c_passed_at == T0 + timedelta(days=9)
    assert fold_attempts(attempts[:-1], []).c_passed is False


def test_a_second_c_pass_does_not_move_the_start_of_the_run():
    attempts = [fact("A", True, i) for i in range(6)] + [fact("C", True, 6), fact("C", True, 9)]
    folded = fold_attempts(attempts, [])
    assert folded.c_passed_at == T0 + timedelta(days=6)
    assert folded.state == ConceptState.SOLID


def test_confirmed_belief_keeps_it_shaky_but_resolved_does_not():
    attempts = [fact("A", True, i) for i in range(6)] + [fact("C", True, 6)]
    confirmed = BeliefRecord(belief_id="b", status=BeliefStatus.CONFIRMED)
    resolved = BeliefRecord(belief_id="b", status=BeliefStatus.RESOLVED)
    assert fold_attempts(attempts, [confirmed]).state == ConceptState.SHAKY
    assert fold_attempts(attempts, [resolved]).state == ConceptState.UNDERSTOOD


def test_counts_and_non_diagnostic_purposes():
    attempts = [fact("A", False, context="diagnostic"), fact("A", False), fact("B", True)]
    folded = fold_attempts(attempts, [])
    assert folded.wrong_count == 2
    assert folded.non_diagnostic_count == 2
    assert folded.test_purposes == frozenset({"A", "B"})


@given(st.lists(st.tuples(st.sampled_from("ABC"), st.booleans(),
                          st.sampled_from(list(Confidence)), st.floats(0, 30)), max_size=40))
def test_mastery_in_unit_range_and_state_follows_the_rule(rows):
    attempts = sorted((fact(p, ok, d, c) for p, ok, c, d in rows), key=lambda a: a.at)
    folded = fold_attempts(attempts, [])
    if folded.mastery is not None:
        assert 0.0 <= folded.mastery <= 1.0
    if folded.state in (ConceptState.UNDERSTOOD, ConceptState.SOLID):
        assert folded.mastery >= 0.8 and folded.c_passed
