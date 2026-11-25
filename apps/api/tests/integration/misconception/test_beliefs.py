"""Wrong beliefs: hypothesis, confirmation, resolution, reopening, challenge. Real database."""

import uuid

import pytest
from sqlalchemy import select

from common.errors import ApiError
from core.schemas import Confidence
from db.models import Misconception, Report
from db.scope import scoped
from misconception.beliefs import (
    challenge_belief,
    check_number_mistake,
    record_belief_pass,
    record_wrong_option,
)

BELIEF = "product-rule-is-product-of-derivatives"


def wrong(student, belief, q, confidence=Confidence.FAIRLY_SURE, confirmation=False):
    with student.session() as s:
        return record_wrong_option(s, student.id, belief, q, confidence, confirmation)


def passed(student, belief, q):
    with student.session() as s:
        return record_belief_pass(s, student.id, belief, q)


@pytest.fixture
def concept(content):
    return content.concept("Product rule")


def test_one_wrong_answer_is_only_a_hypothesis(student, content, concept):
    row = wrong(student, BELIEF, content.question(concept))
    assert row.status == "hypothesis"
    assert row.evidence_count == 1
    assert 0 < row.confidence < 1
    assert row.concept_id == concept


def test_two_distinct_questions_confirm(student, content, concept):
    wrong(student, BELIEF, content.question(concept))
    row = wrong(student, BELIEF, content.question(concept))
    assert row.status == "confirmed"
    assert row.evidence_count == 2


def test_the_same_question_twice_does_not_confirm(student, content, concept):
    q = content.question(concept)
    wrong(student, BELIEF, q)
    row = wrong(student, BELIEF, q)
    assert row.status == "hypothesis"
    assert row.evidence_count == 1


def test_a_wrong_confirmation_question_confirms_at_once(student, content, concept):
    wrong(student, BELIEF, content.question(concept))
    row = wrong(student, BELIEF, content.question(concept, "C"), confirmation=True)
    assert row.status == "confirmed"


def test_more_evidence_and_certainty_raise_confidence(student, content, concept):
    first = wrong(student, BELIEF, content.question(concept), Confidence.GUESSING)
    second = wrong(student, BELIEF, content.question(concept), Confidence.CERTAIN)
    assert second.confidence > first.confidence


def test_a_later_pass_resolves_and_a_new_wrong_answer_reopens(student, content, concept):
    q1, q2, q3 = (content.question(concept) for _ in range(3))
    wrong(student, BELIEF, q1)
    wrong(student, BELIEF, q2)
    resolved = passed(student, BELIEF, q3)
    assert resolved.status == "resolved"
    reopened = wrong(student, BELIEF, q1)
    assert reopened.status == "hypothesis"
    assert reopened.evidence_count == 1  # a fresh cycle: the old evidence is history
    kinds = [e.kind for e in reopened.evidence]
    assert kinds == ["wrong", "wrong", "pass", "wrong"]


def test_pass_without_a_prior_wrong_answer_creates_nothing(student, content, concept):
    assert passed(student, "never-seen", content.question(concept)) is None
    with student.session() as s:
        assert s.scalars(scoped(select(Misconception), Misconception, student.id)).all() == []


def test_pass_on_a_resolved_belief_changes_nothing(student, content, concept):
    wrong(student, BELIEF, content.question(concept))
    first = passed(student, BELIEF, content.question(concept))
    again = passed(student, BELIEF, content.question(concept))
    assert first.status == again.status == "resolved"
    assert len(again.evidence) == len(first.evidence)


def test_state_is_persisted_and_shared_by_questions_of_one_concept_only(student, content, concept):
    other_concept = content.concept("Other")
    wrong(student, BELIEF, content.question(concept))
    wrong(student, BELIEF, content.question(other_concept))
    with student.session() as s:
        statuses = s.scalars(scoped(select(Misconception.status), Misconception, student.id)).all()
    assert statuses == ["hypothesis", "hypothesis"]


def test_unknown_question_is_refused(student):
    with pytest.raises(ApiError) as err, student.session() as s:
        record_wrong_option(s, student.id, BELIEF, uuid.uuid4(), Confidence.GUESSING, False)
    assert err.value.status == 404


def test_challenge_stores_reason_flags_for_review_and_keeps_collecting(student, content, concept):
    row = wrong(student, BELIEF, content.question(concept))
    with student.session() as s:
        challenged = challenge_belief(s, student.id, row.id, "I did not mean that option")
    assert challenged.status == "challenged"
    assert challenged.evidence[-1].kind == "challenge"
    assert challenged.evidence[-1].reason == "I did not mean that option"
    with student.session() as s:
        report = s.execute(scoped(select(Report.target_type, Report.target_id, Report.status, Report.message),
                                  Report, student.id)).one()
    assert tuple(report[:3]) == ("diagnosis", row.id, "open")
    assert "I did not mean that option" in report.message
    # more wrong answers do not undo the challenge; a person reviews it
    again = wrong(student, BELIEF, content.question(concept))
    assert again.status == "challenged"


def test_challenging_twice_files_one_report(student, content, concept):
    row = wrong(student, BELIEF, content.question(concept))
    with student.session() as s:
        challenge_belief(s, student.id, row.id, "first")
    with student.session() as s:
        challenge_belief(s, student.id, row.id, "second")
        assert len(s.scalars(scoped(select(Report), Report, student.id)).all()) == 1


def test_challenge_of_someone_elses_belief_is_not_found(student, other_student, content, concept):
    row = wrong(student, BELIEF, content.question(concept))
    with pytest.raises(ApiError) as err, other_student.session() as s:
        challenge_belief(s, other_student.id, row.id, "not mine")
    assert err.value.status == 404


def test_number_mistake_patterns_are_persisted(student, content, concept):
    q = content.question(concept)
    with student.session() as s:
        found = check_number_mistake(s, student.id, q, answer=-12.5, key=12.5)
    assert [m.kind for m in found] == ["sign_error"]
    with student.session() as s:
        row = s.execute(scoped(select(Misconception.belief_key, Misconception.status), Misconception,
                               student.id)).one()
    assert tuple(row) == ("number:sign_error", "hypothesis")


def test_number_mistake_repeated_on_another_question_is_confirmed(student, content, concept):
    for _ in range(2):
        with student.session() as s:
            check_number_mistake(s, student.id, content.question(concept), answer=1250.0, key=12.5)
    with student.session() as s:
        row = s.execute(scoped(select(Misconception.belief_key, Misconception.status), Misconception,
                               student.id)).one()
    assert tuple(row) == ("number:power_of_ten", "confirmed")


def test_number_mistake_with_known_factor_and_correct_answer(student, content, concept):
    q = content.question(concept)
    with student.session() as s:
        assert check_number_mistake(s, student.id, q, answer=12.5, key=12.5) == []
        found = check_number_mistake(s, student.id, q, answer=39.27, key=12.5, known_factors=[3.14159])
    assert [m.kind for m in found] == ["off_by_factor"]
