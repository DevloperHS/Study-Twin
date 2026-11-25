import math

from core.number_mistakes import detect_number_mistakes
from core.schemas import NumberMistakeKind as K


def kinds(answer, key, factors=()):
    return [m.kind for m in detect_number_mistakes(answer, key, factors)]


def test_correct_answer_has_no_mistake():
    assert kinds(12.0, 12.0) == []
    assert kinds(12.0004, 12.0) == []


def test_sign_error():
    assert kinds(-12.0, 12.0) == [K.SIGN_ERROR]
    assert kinds(5, -5) == [K.SIGN_ERROR]


def test_power_of_ten_slips():
    assert kinds(1200.0, 1.2) == [K.POWER_OF_TEN]
    assert kinds(0.012, 12.0) == [K.POWER_OF_TEN]
    m = detect_number_mistakes(120.0, 12.0)[0]
    assert m.factor == 10.0


def test_sign_and_power_of_ten_together():
    assert kinds(-1200.0, 1.2) == [K.SIGN_ERROR, K.POWER_OF_TEN]


def test_off_by_known_factor_and_its_inverse():
    assert kinds(24.0, 12.0, [2]) == [K.OFF_BY_FACTOR]
    assert kinds(6.0, 12.0, [2]) == [K.OFF_BY_FACTOR]
    assert kinds(12.0 * math.pi, 12.0, [math.pi]) == [K.OFF_BY_FACTOR]


def test_factor_not_in_known_list_is_not_flagged():
    assert kinds(36.0, 12.0, [2]) == []


def test_ten_is_power_of_ten_even_if_listed_as_factor():
    assert kinds(120.0, 12.0, [10]) == [K.POWER_OF_TEN]


def test_unrelated_wrong_answer():
    assert kinds(13.7, 12.0) == []


def test_zero_key_or_zero_answer_never_flagged():
    assert kinds(5.0, 0.0) == []
    assert kinds(0.0, 5.0) == []


def test_ratio_overflow_or_underflow_does_not_raise():
    assert kinds(1e308, 1e-308) == []
    assert kinds(1e-308, 1e308) == []


def test_non_finite_input_is_ignored():
    assert kinds(float("inf"), 5.0) == []
    assert kinds(float("nan"), 5.0) == []
