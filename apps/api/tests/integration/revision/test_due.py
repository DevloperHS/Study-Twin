"""Due today: threshold, ordering, plans, reason text from real attempts."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from core.forgetting import DUE_THRESHOLD
from db.models import RevisionPlan
from db.session import student_session
from revision.due import due_today

NOW = datetime(2026, 6, 1, 9, 0, tzinfo=timezone.utc)


def ago(days: float) -> datetime:
    return NOW - timedelta(days=days)


def seed_practised(world, sid, name, chapter, days_ago, results, state="shaky", mastery=0.4):
    cid = world.concept(name, chapter)
    start = ago(days_ago) - timedelta(hours=len(results) - 1)
    world.attempts(sid, cid, results, start)
    world.mastery(sid, cid, state, mastery=mastery, evidence=len(results), last_practised_at=ago(days_ago))
    return cid


def due(app_engine, sid, now=NOW):
    with student_session(app_engine, sid) as s:
        return due_today(s, sid, now)


def test_only_concepts_below_threshold_are_due_weakest_first(student, world, app_engine):
    ch, sid = world.chapter(), student.id
    oldest = seed_practised(world, sid, "Oldest", ch, 10, [False, False])
    older = seed_practised(world, sid, "Older", ch, 5, [False])
    seed_practised(world, sid, "Recent", ch, 2, [True])
    never = world.concept("Never", ch)
    world.mastery(sid, never, "not_seen", mastery=0.0, evidence=0)

    items = due(app_engine, sid)

    assert [i.concept_id for i in items] == [oldest, older]
    assert all(i.recall < DUE_THRESHOLD for i in items)
    assert items[0].recall < items[1].recall
    assert items[0].priority > items[1].priority


def test_changing_now_changes_the_list(student, world, app_engine):
    sid = student.id
    cid = seed_practised(world, sid, "Slow", world.chapter(), 2, [True])
    assert due(app_engine, sid) == []
    later = due(app_engine, sid, NOW + timedelta(days=10))
    assert [i.concept_id for i in later] == [cid]


def test_reason_numbers_match_the_stored_attempts(student, world, app_engine):
    sid, ch = student.id, world.chapter()
    cid = seed_practised(world, sid, "Chain Rule", ch, 9, [False, False, True, False])

    (item,) = due(app_engine, sid)

    assert item.concept_id == cid
    assert item.reason.startswith(f"Chain Rule was shaky in {ch} (3 wrong of 4).")
    assert "9 days ago" in item.reason


def test_understood_but_faded_concept_says_due_for_review(student, world, app_engine):
    sid = student.id
    cid = world.concept("Limits", world.chapter())
    world.attempts(sid, cid, [True, True], ago(20) - timedelta(hours=1))
    world.mastery(sid, cid, "understood", mastery=0.9, evidence=2, last_practised_at=ago(20), c_passed=True)
    (item,) = due(app_engine, sid)
    assert item.reason.startswith("Limits is due for review.")
    assert "20 days ago" in item.reason


def test_plans_are_upserted_once_per_concept(student, world, app_engine, owner_engine):
    sid = student.id
    cid = seed_practised(world, sid, "Plan Me", world.chapter(), 8, [False])
    first = due(app_engine, sid)
    due(app_engine, sid, NOW + timedelta(hours=3))

    with owner_engine.connect() as conn:
        rows = conn.execute(select(RevisionPlan).where(RevisionPlan.student_id == sid)).all()
    assert len(rows) == 1
    plan = rows[0]
    assert plan.concept_id == cid and plan.status == "pending"
    assert plan.reason.startswith("Plan Me was shaky")
    assert plan.due_until >= plan.due_from
    assert plan.due_from < NOW
    assert abs(plan.priority - first[0].priority) < 0.05


def test_another_students_rows_never_show_up(student, other_student, world, app_engine):
    ch = world.chapter()
    seed_practised(world, other_student.id, "Theirs", ch, 12, [False])
    assert due(app_engine, student.id) == []
