import itertools

import pytest

from core.scoring import PASS_THRESHOLD, score_mcq, score_msq

KEY = {0, 2, 4}


def test_mcq_right_and_wrong():
    assert score_mcq(2, 2).passed and score_mcq(2, 2).score == 1.0
    wrong = score_mcq(1, 2)
    assert not wrong.passed and wrong.score == 0.0


def test_mcq_no_answer_is_wrong():
    assert not score_mcq(None, 2).passed


def test_msq_perfect():
    r = score_msq(KEY, KEY)
    assert r.score == 1.0 and r.passed


def test_msq_one_wrong_decision_still_passes():
    r = score_msq({0, 2}, KEY)  # missed option 4: 4 right, 1 wrong
    assert r.score == pytest.approx(0.6) and r.passed
    r = score_msq({0, 2, 4, 1}, KEY)  # extra option 1: 4 right, 1 wrong
    assert r.score == pytest.approx(0.6) and r.passed


def test_msq_two_wrong_decisions_fail():
    r = score_msq({0}, KEY)  # 3 right, 2 wrong -> 0.2
    assert r.score == pytest.approx(0.2) and not r.passed


def test_msq_score_floored_at_zero():
    r = score_msq({1, 3}, KEY)  # all five decisions wrong
    assert r.score == 0.0 and not r.passed


def test_msq_empty_selection():
    r = score_msq(set(), KEY)  # 2 right (1, 3 not chosen), 3 wrong
    assert r.score == 0.0


def test_msq_rejects_out_of_range_option():
    with pytest.raises(ValueError):
        score_msq({5}, KEY)
    with pytest.raises(ValueError):
        score_msq({0}, {7})


def test_result_never_reveals_counts():
    dumped = score_msq({0}, KEY).model_dump()
    assert set(dumped) == {"score", "passed"}


def test_threshold_is_point_six():
    assert PASS_THRESHOLD == 0.6


def test_exhaustive_pass_matches_at_most_one_wrong():
    for sel in itertools.chain.from_iterable(
        itertools.combinations(range(5), k) for k in range(6)
    ):
        wrong = len(set(sel) ^ KEY)
        assert score_msq(set(sel), KEY).passed == (wrong <= 1)
