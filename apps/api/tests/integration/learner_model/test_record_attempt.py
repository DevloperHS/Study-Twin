"""record_attempt against the real database: saves the attempt, updates mastery through core."""

import uuid

import pytest
from sqlalchemy import select, text

from common.errors import ApiError
from core.bkt import bkt_update, initial_mastery
from core.schemas import ConceptState, Confidence
from db.models import Attempt
from learner_model.service import record_attempt
from tests.integration.learner_model.conftest import BASE


def test_first_attempt_is_saved_and_mastery_follows_core_bkt(world):
    s, kit = world.student(), world.concept()
    a = s.attempt(kit, "A", True, confidence="certain")
    with s.session() as db:
        status = record_attempt(db, s.id, a)

    assert status.evidence_count == 1
    assert status.mastery == pytest.approx(bkt_update(initial_mastery(), True, confidence=Confidence.CERTAIN))
    assert status.state == ConceptState.SHAKY
    assert status.last_practised_at == BASE
    with s.session() as db:
        row = db.scalars(select(Attempt).where(Attempt.id == a.attempt_id)).one()
        assert (row.is_correct, row.score, row.response_ms, row.confidence, row.hints_used) == (
            True, 1.0, 4200, "certain", 0)
        assert row.student_id == s.id and row.question_id == kit.questions["A"]
        assert row.response["selected"] == ["a"]
        assert row.response["_lm"] == {"concept_id": str(kit.concept_id), "purpose": "A", "context": "topic_test"}
    assert world.mastery_rows(s.id)[kit.concept_id][1:3] == (1, "shaky")


def test_a_wrong_certain_answer_is_stronger_evidence_than_a_wrong_guess(world):
    s, kit_a, kit_b = world.student(), world.concept(), world.concept()
    with s.session() as db:
        certain = record_attempt(db, s.id, s.attempt(kit_a, "A", False, confidence="certain"))
        guess = record_attempt(db, s.id, s.attempt(kit_b, "A", False, confidence="guessing"))
    assert certain.mastery < guess.mastery


def test_resubmitting_an_attempt_changes_nothing(world):
    s, kit = world.student(), world.concept()
    a = s.attempt(kit, "A", False)
    with s.session() as db:
        first = record_attempt(db, s.id, a)
    with s.session() as db:
        again = record_attempt(db, s.id, a)
    assert again == first
    assert world.attempt_count(s.id) == 1
    assert world.mastery_rows(s.id)[kit.concept_id][1] == 1


def test_an_attempt_id_owned_by_another_student_is_refused(world):
    a_student, b_student, kit = world.student(), world.student(), world.concept()
    shared_id = uuid.uuid4()
    with a_student.session() as db:
        record_attempt(db, a_student.id, a_student.attempt(kit, "A", True, attempt_id=shared_id))
    with pytest.raises(ApiError) as err:
        with b_student.session() as db:
            record_attempt(db, b_student.id, b_student.attempt(kit, "A", True, attempt_id=shared_id))
    assert err.value.status == 409 and err.value.code == "attempt_id_taken"
    assert world.attempt_count(b_student.id) == 0


def test_unknown_or_unapproved_question_is_refused(world):
    s, kit = world.student(), world.concept(status="draft")
    with pytest.raises(ApiError) as err:
        with s.session() as db:
            record_attempt(db, s.id, s.attempt(kit, "A", True))
    assert err.value.status == 404 and err.value.code == "question_not_found"
    assert world.attempt_count(s.id) == 0


def test_a_pulled_question_does_not_change_history(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        record_attempt(db, s.id, s.attempt(kit, "A", True, 0))
    world.set_question_status(kit.questions["A"], "pulled")
    with s.session() as db:
        status = record_attempt(db, s.id, s.attempt(kit, "B", False, 1))
    assert status.evidence_count == 2


def test_a_response_may_not_use_the_reserved_key():
    from learner_model.schemas import AttemptIn
    with pytest.raises(ValueError):
        AttemptIn(attempt_id=uuid.uuid4(), question_id=uuid.uuid4(), correct=True, score=1.0,
                  response={"_lm": {}}, occurred_at=BASE)


def test_attempt_needs_a_timezone():
    from datetime import datetime
    from learner_model.schemas import AttemptIn
    with pytest.raises(ValueError):
        AttemptIn(attempt_id=uuid.uuid4(), question_id=uuid.uuid4(), correct=True, score=1.0,
                  response={}, occurred_at=datetime(2026, 1, 1))


def test_attempts_are_stored_with_the_evidence_time_as_created_at(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        record_attempt(db, s.id, s.attempt(kit, "A", True, 3))
    with world.owner.begin() as conn:
        created = conn.execute(text("SELECT created_at FROM attempts WHERE student_id = :s"), {"s": s.id}).scalar()
    assert created == BASE.replace(day=5)
