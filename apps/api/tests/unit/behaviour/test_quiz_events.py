"""quiz_answered / quiz_finished: written by the server from one quiz run. A browser can never send them."""

import pytest
from pydantic import ValidationError

from behaviour.router import QuizRunIn
from events_audit.events import CLIENT_EVENT_TYPES, EVENT_TYPES, event_adapter

ANSWER = {"chapter_id": "electrostatics", "question_id": "es-ring-centre-zero", "tier": "normal", "correct": True,
          "answer_ms": 8200, "review_ms": 3100}
FINISHED = {"chapter_id": "electrostatics", "served": 28, "answered": 28, "correct": 20, "total_ms": 540000}


def test_types_exist_but_are_not_client_events():
    assert {"quiz_answered", "quiz_finished"} <= set(EVENT_TYPES)
    assert not {"quiz_answered", "quiz_finished"} & CLIENT_EVENT_TYPES


def test_valid_events_pass():
    assert event_adapter.validate_python({"type": "quiz_answered", "details": ANSWER}).details["tier"] == "normal"
    assert event_adapter.validate_python({"type": "quiz_finished", "details": FINISHED}).details["served"] == 28


@pytest.mark.parametrize("change", [
    {"tier": "easy"}, {"correct": "yes"}, {"correct": 1}, {"answer_ms": -1}, {"answer_ms": 1_800_001},
    {"review_ms": 1_800_001}, {"answer_ms": 1.5}, {"answer_ms": True}, {"question_id": "Has Space"},
    {"chapter_id": "<script>"}, {"x": 1},
])
def test_bad_answer_details_rejected(change):
    with pytest.raises(ValidationError):
        event_adapter.validate_python({"type": "quiz_answered", "details": {**ANSWER, **change}})


@pytest.mark.parametrize("change", [
    {"served": 0}, {"served": 501}, {"answered": 29}, {"correct": 21 + 8}, {"total_ms": 14_400_001}, {"y": 2},
])
def test_bad_finished_details_rejected(change):
    with pytest.raises(ValidationError):
        event_adapter.validate_python({"type": "quiz_finished", "details": {**FINISHED, **change}})


def test_missing_key_rejected():
    with pytest.raises(ValidationError):
        event_adapter.validate_python({"type": "quiz_answered", "details": {k: v for k, v in ANSWER.items() if k != "review_ms"}})


def _run(**kw):
    base = {"idempotency_key": "key-12345678", "chapter_id": "electrostatics", "served": 3, "finished": False,
            "total_ms": 1000, "answers": [
                {"question_id": "q-one", "tier": "normal", "correct": True, "answer_ms": 10, "review_ms": 5},
                {"question_id": "q-two", "tier": "harder", "correct": False, "answer_ms": 20, "review_ms": 6}]}
    return QuizRunIn.model_validate({**base, **kw})


def test_run_ok_unfinished_and_finished():
    assert len(_run().answers) == 2
    third = {"question_id": "q-three", "tier": "very-hard", "correct": True, "answer_ms": 30, "review_ms": 7}
    assert _run(finished=True, answers=[*_run().model_dump()["answers"], third]).finished


@pytest.mark.parametrize("kw", [
    {"finished": True},  # finished but only 2 of 3 answered
    {"served": 1},  # more answers than questions
    {"answers": []},
    {"answers": [{"question_id": "q-one", "tier": "normal", "correct": True, "answer_ms": 1, "review_ms": 1}] * 2},  # twice
    {"idempotency_key": "short"},
    {"chapter_id": "Bad Chapter"},
    {"chapter_id": "vectors"},  # a well formed id, but there is no such chapter
    {"total_ms": "1000"},  # numbers and booleans must be sent as numbers and booleans, not as text
    {"finished": "yes"},
    {"answers": [{"question_id": "q-one", "tier": "normal", "correct": "yes", "answer_ms": 10, "review_ms": 5}]},
    {"answers": [{"question_id": "q-one", "tier": "normal", "correct": True, "answer_ms": "10", "review_ms": 5}]},
    {"extra": 1},
])
def test_bad_runs_rejected(kw):
    with pytest.raises(ValidationError):
        _run(**kw)


def test_a_full_size_run_is_valid():
    """The banks have up to 60 questions: every answer plus quiz_finished is 61 events, more than POST /events takes."""
    answers = [{"question_id": f"q-{'abcdefghij'[i % 10]}-{i}", "tier": "normal", "correct": i % 2 == 0, "answer_ms": 5000, "review_ms": 2000}
               for i in range(60)]
    run = _run(served=60, finished=True, answers=answers)
    assert len(run.answers) == 60 and run.finished
