"""Chapter revision set: missed questions, low mastery, notes, repeating wrong beliefs."""

from datetime import datetime, timedelta, timezone

import pytest

from common.errors import ApiError
from db.session import student_session
from revision.chapter import chapter_revision_set

T0 = datetime(2026, 5, 1, 9, 0, tzinfo=timezone.utc)


def build(app_engine, sid, chapter, subject=None):
    with student_session(app_engine, sid) as s:
        return chapter_revision_set(s, sid, chapter, subject)


def test_the_set_collects_what_the_student_needs(student, other_student, world, app_engine):
    sid, ch = student.id, world.chapter()
    chain = world.concept("Chain Rule", ch)
    power = world.concept("Power Rule", ch)
    solid = world.concept("Sum Rule", ch)
    elsewhere = world.concept("Elsewhere", world.chapter())

    still_wrong = world.question(chain, "Differentiate sin(2x).")
    fixed_later = world.question(chain, "Differentiate (3x)^2.")
    world.attempt(sid, still_wrong, False, T0)
    world.attempt(sid, fixed_later, False, T0 + timedelta(hours=1))
    world.attempt(sid, fixed_later, True, T0 + timedelta(hours=2))
    world.attempt(sid, world.question(elsewhere), False, T0)

    world.mastery(sid, chain, "shaky", mastery=0.3)
    world.mastery(sid, power, "shaky", mastery=0.6)
    world.mastery(sid, solid, "solid", mastery=0.95, c_passed=True)
    world.mastery(sid, elsewhere, "shaky", mastery=0.1)

    keep = world.note(sid, chain, "Remember: outer times inner derivative")
    world.note(sid, elsewhere, "not this chapter")
    world.misconception(sid, chain, "Chain rule means multiply the two functions", evidence=3)
    world.misconception(sid, power, "One-off slip", evidence=1)
    world.misconception(sid, solid, "Old belief", evidence=4, status="resolved")

    # Another student's rows in the same chapter must not leak in.
    world.attempt(other_student.id, world.question(power, "Their question"), False, T0)
    world.note(other_student.id, power, "their note")
    world.mastery(other_student.id, power, "shaky", mastery=0.2)

    out = build(app_engine, sid, ch)

    assert out.chapter == ch
    assert [m.stem for m in out.missed_questions] == ["Differentiate sin(2x)."]
    assert out.missed_questions[0].concept == "Chain Rule"
    assert [(c.name, c.mastery) for c in out.low_mastery] == [("Chain Rule", 0.3), ("Power Rule", 0.6)]
    assert [n.note_id for n in out.notes] == [keep]
    assert [(b.belief, b.evidence_count) for b in out.repeating_beliefs] == [
        ("Chain rule means multiply the two functions", 3)]


def test_unknown_chapter_is_not_found(student, app_engine):
    with pytest.raises(ApiError) as err:
        build(app_engine, student.id, "No such chapter")
    assert err.value.status == 404


def test_subject_separates_equal_chapter_names(student, world, app_engine):
    sid, ch = student.id, world.chapter()
    maths = world.concept("M", ch, subject="Maths")
    physics = world.concept("P", ch, subject="Physics")
    world.mastery(sid, maths, "shaky")
    world.mastery(sid, physics, "shaky")
    assert [c.name for c in build(app_engine, sid, ch, "Physics").low_mastery] == ["P"]
    assert sorted(c.name for c in build(app_engine, sid, ch).low_mastery) == ["M", "P"]


def test_an_empty_set_for_a_fresh_student(student, world, app_engine):
    ch = world.chapter()
    world.concept("Fresh", ch)
    out = build(app_engine, student.id, ch)
    assert (out.missed_questions, out.low_mastery, out.notes, out.repeating_beliefs) == ([], [], [], [])
