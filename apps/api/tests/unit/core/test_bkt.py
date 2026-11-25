import pytest

from core.bkt import bkt_update, initial_mastery
from core.schemas import DEFAULT_BKT, BKTParams, Confidence

P = DEFAULT_BKT


def test_initial_mastery_is_p_init():
    assert initial_mastery(P) == P.p_init


def test_correct_answer_raises_mastery():
    assert bkt_update(0.3, True, P) > 0.3


def test_wrong_answer_lowers_mastery_when_learning_is_small():
    params = BKTParams(p_init=0.3, p_learn=0.01, p_slip=0.1, p_guess=0.2)
    assert bkt_update(0.5, False, params) < 0.5


def test_matches_textbook_formula_at_neutral_confidence():
    m, s, g, learn = 0.4, 0.1, 0.2, 0.15
    posterior = m * (1 - s) / (m * (1 - s) + (1 - m) * g)
    expected = posterior + (1 - posterior) * learn
    params = BKTParams(p_init=0.3, p_learn=learn, p_slip=s, p_guess=g)
    assert bkt_update(m, True, params, Confidence.FAIRLY_SURE) == pytest.approx(expected)


def test_certain_wrong_is_stronger_evidence_than_guessing_wrong():
    certain = bkt_update(0.7, False, P, Confidence.CERTAIN)
    guessing = bkt_update(0.7, False, P, Confidence.GUESSING)
    assert certain < guessing


def test_guessed_correct_is_weaker_evidence_than_sure_correct():
    assert bkt_update(0.4, True, P, Confidence.GUESSING) < bkt_update(0.4, True, P, Confidence.CERTAIN)


@pytest.mark.parametrize("m", [0.0, 1.0])
@pytest.mark.parametrize("correct", [True, False])
def test_extreme_mastery_stays_in_range(m, correct):
    assert 0.0 <= bkt_update(m, correct, P) <= 1.0


def test_degenerate_params_do_not_divide_by_zero():
    params = BKTParams(p_init=0.5, p_learn=0.0, p_slip=0.0, p_guess=0.0)
    assert 0.0 <= bkt_update(1.0, False, params) <= 1.0
    assert 0.0 <= bkt_update(0.0, True, params) <= 1.0


def test_rejects_mastery_outside_range():
    with pytest.raises(ValueError):
        bkt_update(1.5, True, P)
