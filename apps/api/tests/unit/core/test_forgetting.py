from datetime import UTC, datetime, timedelta

import pytest

from core.forgetting import (
    DUE_THRESHOLD,
    MAX_STABILITY_DAYS,
    initial_memory,
    is_due,
    recall_probability,
    review,
)
from core.schemas import Confidence as C

T0 = datetime(2026, 3, 1, tzinfo=UTC)


def days(n):
    return T0 + timedelta(days=n)


def test_recall_is_one_right_after_practice():
    m = initial_memory(T0, difficulty=0.5)
    assert recall_probability(m, T0) == 1.0


def test_recall_is_ninety_percent_at_one_stability():
    m = initial_memory(T0, 0.5)
    assert recall_probability(m, days(m.stability_days)) == pytest.approx(0.9)


def test_recall_falls_over_time_and_never_below_zero():
    m = initial_memory(T0, 0.5)
    ps = [recall_probability(m, days(d)) for d in (0, 1, 5, 30, 400)]
    assert ps == sorted(ps, reverse=True)
    assert all(0 < p <= 1 for p in ps)


def test_clock_going_backwards_counts_as_zero_elapsed():
    m = initial_memory(T0, 0.5)
    assert recall_probability(m, T0 - timedelta(days=3)) == 1.0


def test_correct_review_grows_stability():
    m = initial_memory(T0, 0.5)
    m2 = review(m, days(1), correct=True, difficulty=0.5, confidence=C.FAIRLY_SURE)
    assert m2.stability_days > m.stability_days
    assert m2.last_practised == days(1)


def test_each_correct_review_lasts_longer_than_the_last():
    m = initial_memory(T0, 0.5)
    seen = [m.stability_days]
    for i in range(1, 5):
        m = review(m, days(i * int(m.stability_days) + i), True, 0.5, C.FAIRLY_SURE)
        seen.append(m.stability_days)
    assert seen == sorted(seen) and len(set(seen)) == len(seen)


def test_failure_resets_to_starting_stability():
    m = initial_memory(T0, 0.5)
    for i in range(1, 4):
        m = review(m, days(i * 3), True, 0.5, C.CERTAIN)
    failed = review(m, days(20), correct=False, difficulty=0.5, confidence=C.CERTAIN)
    assert failed.stability_days == initial_memory(T0, 0.5).stability_days


def test_harder_concepts_are_forgotten_faster():
    assert initial_memory(T0, 0.9).stability_days < initial_memory(T0, 0.1).stability_days
    easy = review(initial_memory(T0, 0.1), days(1), True, 0.1, C.FAIRLY_SURE)
    hard = review(initial_memory(T0, 0.9), days(1), True, 0.9, C.FAIRLY_SURE)
    assert easy.stability_days > hard.stability_days


def test_sure_correct_answers_last_longer_than_guessed_ones():
    m = initial_memory(T0, 0.5)
    sure = review(m, days(1), True, 0.5, C.CERTAIN)
    guess = review(m, days(1), True, 0.5, C.GUESSING)
    assert sure.stability_days > guess.stability_days


def test_reviewing_late_gives_a_bigger_gain_than_reviewing_early():
    m = initial_memory(T0, 0.5)
    early = review(m, T0 + timedelta(hours=1), True, 0.5, C.FAIRLY_SURE)
    late = review(m, days(10), True, 0.5, C.FAIRLY_SURE)
    assert late.stability_days > early.stability_days


def test_is_due_uses_threshold():
    assert is_due(0.5, DUE_THRESHOLD)
    assert not is_due(0.95, DUE_THRESHOLD)
    assert not is_due(0.7, 0.7)  # due only when strictly below


def test_due_time_arrives():
    m = initial_memory(T0, 0.5)
    assert not is_due(recall_probability(m, T0))
    assert is_due(recall_probability(m, days(60)))


def test_stability_is_capped_after_many_reviews():
    m = initial_memory(T0, 0.0)
    for i in range(1, 200):
        m = review(m, days(i), True, 0.0, C.CERTAIN)
    assert m.stability_days == MAX_STABILITY_DAYS
    assert 0 < recall_probability(m, days(300)) <= 1


def test_difficulty_must_be_in_range():
    with pytest.raises(ValueError):
        initial_memory(T0, 1.5)
