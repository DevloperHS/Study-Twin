"""Plain-words evidence line, provisional flag, carried-forward rule and estimate confidence."""

import pytest

from core.schemas import ConceptState
from learner_model.fold import (
    estimate_confidence,
    evidence_note,
    is_carried_forward,
    is_provisional,
)

FULL_TEST = frozenset("ABC")


@pytest.mark.parametrize("total,wrong,non_diag,expected", [
    (0, 0, 0, False),   # nothing yet is not an estimate at all
    (3, 0, 0, True),    # only the diagnostic so far
    (2, 1, 2, True),    # fewer than 3 answers
    (3, 1, 3, False),
    (4, 3, 4, False),
])
def test_provisional(total, wrong, non_diag, expected):
    assert is_provisional(total, non_diag) is expected


@pytest.mark.parametrize("state,purposes,expected", [
    (ConceptState.SHAKY, FULL_TEST, True),                 # finished the topic and did not pass
    (ConceptState.SHAKY, frozenset("AB"), False),          # topic not finished yet
    (ConceptState.SHAKY, frozenset(), False),              # diagnostic only
    (ConceptState.UNDERSTOOD, FULL_TEST, False),
    (ConceptState.SOLID, FULL_TEST, False),
    (ConceptState.NOT_SEEN, frozenset(), False),
])
def test_carried_forward(state, purposes, expected):
    assert is_carried_forward(state, purposes) is expected


@pytest.mark.parametrize("total,wrong,provisional,expected", [
    (0, 0, False, "No answers yet, so there is no estimate."),
    (4, 3, False, "Based on 4 answers, 3 of them wrong."),
    (1, 1, True, "Based on 1 answer, which was wrong. This is an early estimate and may change."),
    (1, 0, True, "Based on 1 answer, which was right. This is an early estimate and may change."),
    (3, 0, False, "Based on 3 answers, all right."),
    (2, 2, True, "Based on 2 answers, all wrong. This is an early estimate and may change."),
])
def test_evidence_note(total, wrong, provisional, expected):
    assert evidence_note(total, wrong, provisional) == expected


@pytest.mark.parametrize("total,provisional,expected", [
    (0, False, "low"), (2, True, "low"), (3, True, "low"), (3, False, "medium"),
    (5, False, "medium"), (6, False, "high"), (12, False, "high"),
])
def test_estimate_confidence(total, provisional, expected):
    assert estimate_confidence(total, provisional) == expected


def test_notes_never_state_a_weakness_as_fact():
    for total in range(8):
        for wrong in range(total + 1):
            note = evidence_note(total, wrong, total < 3).lower()
            assert "you do not" not in note and "you don't" not in note and "weak" not in note
