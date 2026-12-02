"""Pure fold: one student's behaviour events for one chapter in, a BehaviourProfile out.

No database, no clock, no randomness. It sums counts and durations and keeps the latest answer to each question.
It never decides what a student knows: it does not touch mastery, concept states or beliefs (learner_model owns those).
Events are folded in (occurred_at, id) order, so the order they arrive in does not matter.
"""

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from statistics import median_low
from typing import Any

from behaviour.chapters import BOOK_CHAPTER, CHAPTER_BOOKS
from behaviour.schemas import (
    BehaviourProfile,
    ChapterCoverage,
    Evidence,
    PageStats,
    QuestionStats,
    QuizStats,
    TierStats,
)
from events_audit.events import QUIZ_TIERS

_ACTION_FIELD = {"page_viewed": "seconds", "tapped": "taps", "slider_moved": "slider_moves", "rotated": "rotations",
                 "lens_opened": "lens_opens"}


@dataclass(frozen=True, slots=True)
class EventFact:
    id: int
    type: str
    occurred_at: datetime
    details: Mapping[str, Any]


def _median(values: list[int]) -> int | None:
    return median_low(values) if values else None


def fold_profile(chapter_id: str, events: Sequence[EventFact]) -> BehaviourProfile:
    """Raises KeyError for a chapter with no notes book and quiz bank."""
    _book, pages_total = CHAPTER_BOOKS[chapter_id]
    pages: dict[int, dict[str, int]] = defaultdict(lambda: dict.fromkeys(_ACTION_FIELD.values(), 0))
    last: dict[str, EventFact] = {}  # question id -> latest answer
    attempts: defaultdict[str, int] = defaultdict(int)
    answers: list[EventFact] = []
    finishes = notes_events = 0

    for e in sorted(events, key=lambda e: (e.occurred_at, e.id)):
        d = e.details
        if e.type == "notes_activity":
            page = d.get("page")
            if BOOK_CHAPTER.get(d.get("book")) != chapter_id or not isinstance(page, int) or not 1 <= page <= pages_total:
                continue
            field = _ACTION_FIELD.get(d.get("action"))
            if field is None:
                continue
            pages[page][field] += int(d["count"])
            notes_events += 1
        elif e.type == "quiz_answered" and d.get("chapter_id") == chapter_id:
            answers.append(e)
            attempts[d["question_id"]] += 1
            last[d["question_id"]] = e
        elif e.type == "quiz_finished" and d.get("chapter_id") == chapter_id:
            finishes += 1

    tiers = []
    for tier in QUIZ_TIERS:
        in_tier = [a.details for a in answers if a.details["tier"] == tier]
        if in_tier:
            tiers.append(TierStats(tier=tier, answered=len(in_tier), correct=sum(1 for d in in_tier if d["correct"]),
                                   median_answer_ms=_median([d["answer_ms"] for d in in_tier])))
    quiz = QuizStats(
        answered=len(answers), correct=sum(1 for a in answers if a.details["correct"]), runs_finished=finishes,
        median_answer_ms=_median([a.details["answer_ms"] for a in answers]),
        median_review_ms=_median([a.details["review_ms"] for a in answers]), by_tier=tiers)
    questions = [QuestionStats(question_id=qid, tier=e.details["tier"], attempts=attempts[qid], last_correct=e.details["correct"],
                               last_answer_ms=e.details["answer_ms"], last_review_ms=e.details["review_ms"])
                 for qid, e in sorted(last.items())]
    stats = [PageStats(page=p, **v) for p, v in sorted(pages.items())]
    return BehaviourProfile(
        chapter_id=chapter_id, pages_total=pages_total, pages_seen=[s.page for s in stats],
        notes_seconds=sum(s.seconds for s in stats), pages=stats, quiz=quiz, questions=questions,
        evidence=Evidence(notes_events=notes_events, quiz_answers=len(answers), quiz_finishes=finishes))


def coverage_of(profile: BehaviourProfile) -> ChapterCoverage:
    """Pages opened over pages in the book, as a whole percent."""
    seen = len(profile.pages_seen)
    return ChapterCoverage(chapter_id=profile.chapter_id, pages_total=profile.pages_total, pages_seen=seen,
                           percent=round(100 * seen / profile.pages_total), notes_seconds=profile.notes_seconds)


def split_by_chapter(events: Sequence[EventFact]) -> dict[str, list[EventFact]]:
    """One student's behaviour events, each filed under its chapter, so one database read serves every chapter.
    Every chapter is a key (an empty list when it has no events). Events of another type or of an unknown book or
    chapter are left out."""
    by: dict[str, list[EventFact]] = {c: [] for c in CHAPTER_BOOKS}
    for e in events:
        chapter = BOOK_CHAPTER.get(e.details.get("book")) if e.type == "notes_activity" else e.details.get("chapter_id") if e.type in ("quiz_answered", "quiz_finished") else None
        if chapter in by:
            by[chapter].append(e)
    return by
