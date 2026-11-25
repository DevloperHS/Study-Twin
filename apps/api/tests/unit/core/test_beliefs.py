from core.beliefs import blocks_understanding, challenge, record_pass, record_wrong
from core.schemas import BeliefStatus as S


def test_single_wrong_answer_is_only_a_hypothesis():
    rec = record_wrong(None, "b1", "q1")
    assert rec.status == S.HYPOTHESIS
    assert rec.evidence_question_ids == frozenset({"q1"})


def test_wrong_on_confirmation_question_confirms():
    rec = record_wrong(record_wrong(None, "b1", "q1"), "b1", "q2", is_confirmation=True)
    assert rec.status == S.CONFIRMED


def test_second_distinct_question_confirms():
    rec = record_wrong(record_wrong(None, "b1", "q1"), "b1", "q2")
    assert rec.status == S.CONFIRMED


def test_same_question_twice_is_not_separate_evidence():
    rec = record_wrong(record_wrong(None, "b1", "q1"), "b1", "q1")
    assert rec.status == S.HYPOTHESIS


def test_pass_resolves_hypothesis_and_confirmed():
    hyp = record_wrong(None, "b1", "q1")
    assert record_pass(hyp).status == S.RESOLVED
    conf = record_wrong(hyp, "b1", "q2")
    assert record_pass(conf).status == S.RESOLVED


def test_wrong_after_resolved_reopens_as_new_hypothesis():
    res = record_pass(record_wrong(None, "b1", "q1"))
    again = record_wrong(res, "b1", "q9")
    assert again.status == S.HYPOTHESIS
    assert again.evidence_question_ids == frozenset({"q9"})


def test_challenge_from_any_status_and_it_sticks():
    hyp = record_wrong(None, "b1", "q1")
    ch = challenge(hyp)
    assert ch.status == S.CHALLENGED
    assert record_wrong(ch, "b1", "q2").status == S.CHALLENGED
    assert record_pass(ch).status == S.CHALLENGED
    assert challenge(record_pass(hyp)).status == S.CHALLENGED


def test_only_confirmed_blocks_understanding():
    hyp = record_wrong(None, "b1", "q1")
    conf = record_wrong(hyp, "b1", "q2")
    assert blocks_understanding([conf])
    assert not blocks_understanding([hyp, challenge(conf), record_pass(conf)])
    assert not blocks_understanding([])


def test_records_are_immutable():
    import pytest
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        record_wrong(None, "b1", "q1").status = S.RESOLVED
