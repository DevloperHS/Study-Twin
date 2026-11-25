"""AttemptIn validation: no database needed."""

import uuid
from datetime import UTC, datetime

import pytest

from learner_model.schemas import AttemptIn


def make(**over):
    base = {"attempt_id": uuid.uuid4(), "question_id": uuid.uuid4(), "correct": True, "score": 1.0,
            "response": {}, "occurred_at": datetime(2026, 1, 1, tzinfo=UTC)}
    return AttemptIn(**{**base, **over})


def test_a_response_may_not_use_the_reserved_key():
    with pytest.raises(ValueError):
        make(response={"_lm": {}})


def test_attempt_needs_a_timezone():
    with pytest.raises(ValueError):
        make(occurred_at=datetime(2026, 1, 1))


@pytest.mark.parametrize("field,value", [("score", 1.5), ("score", -0.1), ("hints_used", -1),
                                         ("response_ms", -5), ("confidence", "very"), ("context", "exam")])
def test_out_of_range_values_are_rejected(field, value):
    with pytest.raises(ValueError):
        make(**{field: value})


def test_defaults():
    a = make()
    assert (a.confidence, a.hints_used, a.context, a.session_id) == (None, 0, "topic_test", None)
