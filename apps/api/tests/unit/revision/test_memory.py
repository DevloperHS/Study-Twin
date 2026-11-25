"""Replay of history into a forgetting state, and the plain-words reason (no database)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from core.forgetting import DUE_THRESHOLD, initial_memory, recall_probability
from core.schemas import Confidence
from revision.memory import Practice, Step, next_review_at, replay
from revision.reasons import why_text

T0 = datetime(2026, 6, 1, 9, 0, tzinfo=UTC)


def step(days, correct=True, confidence=Confidence.FAIRLY_SURE):
    return Step(T0 + timedelta(days=days), correct, confidence, True)


def test_no_history_and_no_last_practised_means_no_memory():
    assert replay([], 3, None) is None


def test_no_history_falls_back_to_last_practised():
    assert replay([], 3, T0) == initial_memory(T0, 0.5)


def test_replay_ignores_input_order_and_grows_with_correct_reviews():
    ordered = replay([step(0), step(2), step(5)], 3, None)
    shuffled = replay([step(5), step(0), step(2)], 3, None)
    assert ordered == shuffled
    assert ordered.stability_days > initial_memory(T0, 0.5).stability_days
    assert ordered.last_practised == T0 + timedelta(days=5)


def test_a_failure_resets_to_the_starting_stability():
    memory = replay([step(0), step(2), step(5, correct=False)], 3, None)
    assert memory.stability_days == initial_memory(T0, 0.5).stability_days


def test_later_last_practised_wins_but_keeps_stability():
    base = replay([step(0)], 3, None)
    later = replay([step(0)], 3, T0 + timedelta(days=3))
    assert later.last_practised == T0 + timedelta(days=3) and later.stability_days == base.stability_days


def test_next_review_is_when_recall_crosses_the_threshold():
    memory = initial_memory(T0, 0.5)
    at = next_review_at(memory)
    assert recall_probability(memory, at) == pytest.approx(DUE_THRESHOLD)


def practice(**kw):
    base = {
        "concept_id": uuid.uuid4(), "name": "Chain Rule", "chapter": "Differentiation", "subject": "Maths",
        "difficulty": 3, "state": "shaky", "mastery": 0.3, "memory": initial_memory(T0, 0.5), "wrong": 3,
        "total": 4,
    }
    return Practice(**{**base, **kw})


def test_reason_for_shaky_uses_counts_and_days():
    text = why_text(practice(), T0 + timedelta(days=1))
    assert text == "Chain Rule was shaky in Differentiation (3 wrong of 4). You last practised it 1 day ago."


def test_reason_for_shaky_without_attempts_has_no_counts():
    text = why_text(practice(wrong=0, total=0), T0 + timedelta(days=4))
    assert text == "Chain Rule was shaky in Differentiation. You last practised it 4 days ago."


def test_reason_for_faded_concept():
    assert why_text(practice(state="understood"), T0 + timedelta(days=9)).startswith(
        "Chain Rule is due for review. You last practised it 9 days ago.")
