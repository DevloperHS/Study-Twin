from datetime import UTC, datetime, timedelta

from core.beliefs import record_wrong
from core.concept_state import MIN_REVIEW_GAP, concept_state
from core.schemas import ConceptState as S

T0 = datetime(2026, 3, 1, 9, 0, tzinfo=UTC)
CONFIRMED = record_wrong(record_wrong(None, "b", "q1"), "b", "q2")
HYPOTHESIS = record_wrong(None, "b", "q1")


def state(mastery=0.5, n=3, c_at=None, reviews=(), beliefs=()):
    return concept_state(mastery, n, c_at, reviews, beliefs)


def test_no_evidence_is_not_seen():
    assert state(n=0) == S.NOT_SEEN


def test_low_mastery_is_shaky():
    assert state(mastery=0.5) == S.SHAKY


def test_high_mastery_without_c_pass_is_shaky():
    assert state(mastery=0.95, c_at=None) == S.SHAKY


def test_c_pass_with_low_mastery_is_shaky():
    assert state(mastery=0.79, c_at=T0) == S.SHAKY


def test_mastery_and_c_pass_is_understood():
    assert state(mastery=0.8, c_at=T0) == S.UNDERSTOOD


def test_confirmed_belief_forces_shaky():
    assert state(mastery=0.95, c_at=T0, beliefs=[CONFIRMED]) == S.SHAKY


def test_hypothesis_does_not_block_understood():
    assert state(mastery=0.9, c_at=T0, beliefs=[HYPOTHESIS]) == S.UNDERSTOOD


def test_review_pass_after_two_days_is_solid():
    r = T0 + MIN_REVIEW_GAP
    assert state(mastery=0.9, c_at=T0, reviews=[r]) == S.SOLID


def test_review_pass_too_soon_stays_understood():
    r = T0 + MIN_REVIEW_GAP - timedelta(minutes=1)
    assert state(mastery=0.9, c_at=T0, reviews=[r]) == S.UNDERSTOOD


def test_solid_is_lost_when_mastery_drops_or_belief_confirmed():
    r = T0 + timedelta(days=5)
    assert state(mastery=0.6, c_at=T0, reviews=[r]) == S.SHAKY
    assert state(mastery=0.9, c_at=T0, reviews=[r], beliefs=[CONFIRMED]) == S.SHAKY


def test_min_gap_is_two_days():
    assert MIN_REVIEW_GAP == timedelta(days=2)
