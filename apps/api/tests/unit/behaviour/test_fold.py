"""The behaviour profile is a pure fold over a student's events: counts, durations and ids, never a verdict."""

import random
from datetime import UTC, datetime, timedelta

from behaviour.fold import EventFact, fold_profile

T0 = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
_next = iter(range(1, 10_000))


def notes(book, page, action, count, minutes=0):
    return EventFact(next(_next), "notes_activity", T0 + timedelta(minutes=minutes),
                     {"book": book, "page": page, "action": action, "count": count})


def answer(chapter, qid, tier, correct, a_ms, r_ms, minutes=0):
    return EventFact(next(_next), "quiz_answered", T0 + timedelta(minutes=minutes), {
        "chapter_id": chapter, "question_id": qid, "tier": tier, "correct": correct, "answer_ms": a_ms, "review_ms": r_ms})


def finished(chapter, served, answered, correct, minutes=0):
    return EventFact(next(_next), "quiz_finished", T0 + timedelta(minutes=minutes), {
        "chapter_id": chapter, "served": served, "answered": answered, "correct": correct, "total_ms": 1000})


def test_no_events_is_an_empty_profile_with_the_page_total():
    p = fold_profile("electrostatics", [])
    assert (p.pages_total, p.pages_seen, p.notes_seconds, p.pages) == (6, [], 0, [])
    assert p.quiz.answered == 0 and p.quiz.median_answer_ms is None and p.questions == []
    assert p.evidence.notes_events == 0 and p.evidence.quiz_answers == 0


def test_notes_activity_adds_up_per_page():
    ev = [notes("electrostatics", 2, "page_viewed", 40), notes("electrostatics", 2, "page_viewed", 20),
          notes("electrostatics", 2, "tapped", 5), notes("electrostatics", 5, "page_viewed", 30),
          notes("electrostatics", 5, "slider_moved", 3), notes("electrostatics", 5, "rotated", 2),
          notes("electrostatics", 5, "lens_opened", 1)]
    p = fold_profile("electrostatics", ev)
    assert p.pages_seen == [2, 5] and p.notes_seconds == 90
    by = {s.page: s for s in p.pages}
    assert (by[2].seconds, by[2].taps) == (60, 5)
    assert (by[5].seconds, by[5].slider_moves, by[5].rotations, by[5].lens_opens) == (30, 3, 2, 1)


def test_a_page_with_only_a_tap_still_counts_as_opened():
    assert fold_profile("electrostatics", [notes("electrostatics", 3, "tapped", 1)]).pages_seen == [3]


def test_other_chapters_and_unknown_books_are_ignored():
    ev = [notes("magnetism", 4, "page_viewed", 99), notes("not-a-book", 1, "page_viewed", 99),
          answer("magnetism", "m-1", "normal", True, 1000, 500)]
    p = fold_profile("electrostatics", ev)
    assert p.pages_seen == [] and p.quiz.answered == 0 and p.evidence.notes_events == 0


def test_newton_book_file_name_maps_to_its_chapter():
    p = fold_profile("newtons-laws-of-motion", [notes("newton-laws", 3, "page_viewed", 12)])
    assert p.pages_seen == [3] and p.pages_total == 4


def test_a_page_outside_the_book_is_ignored():
    assert fold_profile("electrostatics", [notes("electrostatics", 99, "page_viewed", 5)]).pages_seen == []


def test_quiz_counts_medians_and_tiers():
    ev = [answer("electrostatics", "q1", "normal", True, 4000, 1000), answer("electrostatics", "q2", "normal", False, 9000, 3000),
          answer("electrostatics", "q3", "harder", True, 12000, 2000), finished("electrostatics", 3, 3, 2)]
    p = fold_profile("electrostatics", ev)
    assert (p.quiz.answered, p.quiz.correct, p.quiz.runs_finished) == (3, 2, 1)
    assert (p.quiz.median_answer_ms, p.quiz.median_review_ms) == (9000, 2000)
    tiers = {t.tier: t for t in p.quiz.by_tier}
    assert (tiers["normal"].answered, tiers["normal"].correct) == (2, 1)
    assert tiers["harder"].median_answer_ms == 12000
    assert [t.tier for t in p.quiz.by_tier] == ["normal", "harder"]  # tier order, tiers never used are left out


def test_a_question_answered_twice_keeps_the_latest_and_counts_attempts():
    ev = [answer("electrostatics", "q1", "normal", False, 8000, 100, minutes=0),
          answer("electrostatics", "q1", "normal", True, 3000, 200, minutes=60)]
    (q,) = fold_profile("electrostatics", ev).questions
    assert (q.question_id, q.attempts, q.last_correct, q.last_answer_ms, q.last_review_ms) == ("q1", 2, True, 3000, 200)


def test_latest_is_by_time_then_id_not_by_input_order():
    first = answer("electrostatics", "q1", "normal", False, 1, 1, minutes=0)
    later = answer("electrostatics", "q1", "normal", True, 2, 2, minutes=5)
    assert fold_profile("electrostatics", [later, first]).questions[0].last_correct is True


def test_input_order_does_not_change_the_profile():
    ev = [notes("electrostatics", 2, "page_viewed", 40, 0), notes("electrostatics", 3, "tapped", 2, 1),
          answer("electrostatics", "q1", "normal", True, 5000, 900, 2), answer("electrostatics", "q2", "harder", False, 7000, 800, 3),
          answer("electrostatics", "q1", "normal", False, 6000, 700, 9), finished("electrostatics", 2, 2, 1, 10)]
    want = fold_profile("electrostatics", ev)
    for seed in range(5):
        shuffled = ev[:]
        random.Random(seed).shuffle(shuffled)
        assert fold_profile("electrostatics", shuffled) == want


def test_a_resent_identical_fold_is_the_same():
    ev = [notes("electrostatics", 2, "page_viewed", 40), answer("electrostatics", "q1", "normal", True, 5000, 900)]
    assert fold_profile("electrostatics", ev) == fold_profile("electrostatics", list(ev))


def test_an_unknown_chapter_raises():
    import pytest
    with pytest.raises(KeyError):
        fold_profile("vectors", [])


# ---------- splitting one student's events by chapter (one database read serves every chapter) ----------
from behaviour.fold import split_by_chapter


def test_split_puts_each_event_with_its_chapter():
    ev = [notes("electrostatics", 2, "page_viewed", 40), notes("magnetism", 3, "tapped", 2), notes("newton-laws", 1, "page_viewed", 5),
          answer("solid-state", "s-1", "normal", True, 1000, 500), finished("solid-state", 1, 1, 1),
          answer("three-dimensional-geometry", "g-1", "harder", False, 2000, 500)]
    by = split_by_chapter(ev)
    assert set(by) == {"electrostatics", "magnetism", "newtons-laws-of-motion", "solid-state", "three-dimensional-geometry"}
    assert [e.type for e in by["solid-state"]] == ["quiz_answered", "quiz_finished"]
    assert len(by["electrostatics"]) == 1 and len(by["newtons-laws-of-motion"]) == 1


def test_split_drops_unknown_books_and_chapters_and_other_types():
    ev = [notes("not-a-book", 1, "page_viewed", 9), answer("vectors", "v-1", "normal", True, 1, 1),
          EventFact(99, "session_started", T0, {"planned_minutes": 15})]
    by = split_by_chapter(ev)
    assert all(v == [] for v in by.values()) and len(by) == 5


def test_a_split_profile_equals_one_built_from_that_chapters_events_alone():
    ev = [notes("electrostatics", 2, "page_viewed", 40), notes("magnetism", 3, "tapped", 2), answer("electrostatics", "q1", "normal", True, 5000, 900),
          answer("magnetism", "m1", "normal", False, 3000, 400)]
    by = split_by_chapter(ev)
    for chapter in by:
        assert fold_profile(chapter, by[chapter]) == fold_profile(chapter, [e for e in ev if e in by[chapter]])
