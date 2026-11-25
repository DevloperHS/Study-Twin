"""review_result: each correct review lengthens memory, a failure resets it; why-this."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from common.errors import ApiError
from core.forgetting import initial_memory
from db.models import MasteryState, RevisionPlan
from db.session import student_session
from revision.due import due_today, why
from revision.memory import load_practice
from revision.review import review_result

NOW = datetime(2026, 6, 1, 9, 0, tzinfo=UTC)


def practised(world, sid, name="Chain Rule", days_ago=3, results=(False,), state="shaky"):
    cid = world.concept(name, world.chapter())
    start = NOW - timedelta(days=days_ago) - timedelta(hours=len(results) - 1)
    world.attempts(sid, cid, list(results), start)
    strong = state in ("understood", "solid")
    world.mastery(sid, cid, state, mastery=0.9 if strong else 0.4, evidence=len(results), c_passed=strong,
                  last_practised_at=NOW - timedelta(days=days_ago))
    return cid


def stability(app_engine, sid, cid):
    with student_session(app_engine, sid) as s:
        return load_practice(s, sid)[cid].memory.stability_days


def review(app_engine, sid, cid, correct, when, confidence="fairly_sure"):
    with student_session(app_engine, sid) as s:
        return review_result(s, sid, cid, correct, confidence, when)


def due_ids(app_engine, sid):
    with student_session(app_engine, sid) as s:
        return [i.concept_id for i in due_today(s, sid, NOW)]


def test_correct_reviews_lengthen_memory_and_a_failure_resets_it(student, world, app_engine):
    sid = student.id
    cid = practised(world, sid)
    start = stability(app_engine, sid, cid)
    assert start == initial_memory(NOW, 0.5).stability_days

    first = review(app_engine, sid, cid, True, NOW)
    second = review(app_engine, sid, cid, True, NOW + timedelta(days=4))
    assert start < first.stability_days < second.stability_days
    assert stability(app_engine, sid, cid) == pytest.approx(second.stability_days)

    reset = review(app_engine, sid, cid, False, NOW + timedelta(days=12))
    assert reset.stability_days == start
    assert reset.last_practised == NOW + timedelta(days=12)
    assert reset.next_review_at - reset.last_practised < second.next_review_at - second.last_practised


def test_concurrent_reviews_of_one_concept_leave_one_pending_plan(student, world, app_engine, owner_engine):
    sid = student.id
    cid = practised(world, sid, days_ago=9)
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(lambda i: review(app_engine, sid, cid, True, NOW + timedelta(minutes=i)), range(6)))
    with owner_engine.connect() as conn:
        statuses = [r.status for r in conn.execute(select(RevisionPlan).where(RevisionPlan.student_id == sid))]
    assert statuses.count("pending") == 1


def test_certain_correct_review_lengthens_more_than_guessing(student, world, app_engine):
    sid = student.id
    a, b = practised(world, sid, "A"), practised(world, sid, "B")
    guess = review(app_engine, sid, a, True, NOW, "guessing")
    sure = review(app_engine, sid, b, True, NOW, "certain")
    assert sure.stability_days > guess.stability_days


def test_review_is_persisted_and_the_item_leaves_the_due_list(student, world, app_engine, owner_engine):
    sid = student.id
    cid = practised(world, sid, days_ago=9)
    assert due_ids(app_engine, sid) == [cid]

    outcome = review(app_engine, sid, cid, True, NOW)

    assert due_ids(app_engine, sid) == []
    (event,) = world.events(sid, "question_answered")
    assert event["concept_id"] == cid
    assert event["details"] == {"source": "revision_review", "correct": True, "confidence": "fairly_sure"}
    with owner_engine.connect() as conn:
        mastery = conn.execute(select(MasteryState).where(MasteryState.student_id == sid)).one()
        plans = conn.execute(select(RevisionPlan).where(RevisionPlan.student_id == sid)).all()
    assert mastery.last_practised_at == NOW
    assert sorted(p.status for p in plans) == ["done", "pending"]
    pending = next(p for p in plans if p.status == "pending")
    assert pending.due_from == outcome.next_review_at > NOW


def test_reviewing_something_never_practised_is_not_found(student, world, app_engine):
    sid = student.id
    unseen = world.concept("Unseen", world.chapter())
    world.mastery(sid, unseen, "not_seen", mastery=0.0, evidence=0)
    for cid in (unseen, world.concept("No row", world.chapter())):
        with pytest.raises(ApiError) as err:
            review(app_engine, sid, cid, True, NOW)
        assert err.value.status == 404


def test_why_uses_the_real_attempt_counts(student, world, app_engine):
    sid = student.id
    cid = practised(world, sid, results=(False, False, True, False), days_ago=9)
    with student_session(app_engine, sid) as s:
        w = why(s, sid, cid, NOW)
    assert w.reason.startswith("Chain Rule was shaky in ")
    assert "(3 wrong of 4)" in w.reason
    assert (w.evidence.wrong, w.evidence.total, w.evidence.days_since_practice) == (3, 4, 9)
    assert w.evidence.state == "shaky" and w.evidence.recall < 0.7


def test_why_is_not_found_when_nothing_needs_revising(student, world, app_engine):
    sid = student.id
    fine = practised(world, sid, "Fine", days_ago=0, results=(True,), state="understood")
    with student_session(app_engine, sid) as s, pytest.raises(ApiError) as err:
        why(s, sid, fine, NOW)
    assert err.value.status == 404
