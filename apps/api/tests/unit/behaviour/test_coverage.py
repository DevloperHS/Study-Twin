"""Coverage: how many of a chapter's notes pages the student opened. The progress bar reads it."""

from datetime import UTC, datetime, timedelta

from behaviour.fold import EventFact, coverage_of, fold_profile

T0 = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)


def notes(book, page, action, count, i=0):
    return EventFact(i + 1, "notes_activity", T0 + timedelta(seconds=i), {"book": book, "page": page, "action": action, "count": count})


def test_no_activity_is_zero_percent_of_the_pages():
    c = coverage_of(fold_profile("electrostatics", []))
    assert (c.chapter_id, c.pages_total, c.pages_seen, c.percent, c.notes_seconds) == ("electrostatics", 6, 0, 0, 0)


def test_percent_is_pages_opened_over_pages_in_the_book():
    ev = [notes("electrostatics", 1, "page_viewed", 20, 0), notes("electrostatics", 2, "page_viewed", 40, 1), notes("electrostatics", 3, "tapped", 1, 2)]
    c = coverage_of(fold_profile("electrostatics", ev))
    assert (c.pages_seen, c.pages_total, c.percent, c.notes_seconds) == (3, 6, 50, 60)


def test_percent_rounds_and_reaches_100_only_when_every_page_was_opened():
    book = [notes("magnetism", p, "page_viewed", 5, p) for p in range(1, 15)]  # 14 of 15 pages
    assert coverage_of(fold_profile("magnetism", book)).percent == 93
    book.append(notes("magnetism", 15, "page_viewed", 5, 15))
    assert coverage_of(fold_profile("magnetism", book)).percent == 100


def test_quiz_answers_do_not_count_as_opening_pages():
    ev = [EventFact(1, "quiz_answered", T0, {"chapter_id": "electrostatics", "question_id": "q", "tier": "normal", "correct": True, "answer_ms": 1, "review_ms": 1})]
    assert coverage_of(fold_profile("electrostatics", ev)).pages_seen == 0
