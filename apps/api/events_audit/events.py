"""Typed events: one model per event type from docs/specs/00-overview.md.

Every event has `type`, `occurred_at`, `concept_id`, `session_id` and a small `details` object.
The student id is NOT a field: it comes from the token (or the calling component), never from a body.
"""

from __future__ import annotations

import json
import math
import re
import uuid
from typing import Annotated, Literal, get_args

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, TypeAdapter, field_validator

from llm.privacy import contains_personal_data

MAX_DETAILS_KEYS = 20
MAX_DETAILS_BYTES = 1024  # the database check allows 2048; we are stricter
MAX_DETAIL_STRING = 200

_KEY = re.compile(r"[a-z][a-z0-9_]{0,39}")

Scalar = str | int | float | bool | None


def check_details(details: dict[str, Scalar]) -> dict[str, Scalar]:
    """Small, flat, free of emails and phone numbers. Raises ValueError. Shared with the audit log."""
    if len(details) > MAX_DETAILS_KEYS:
        raise ValueError(f"details has more than {MAX_DETAILS_KEYS} keys")
    for key, value in details.items():
        if not _KEY.fullmatch(key):
            raise ValueError("details keys are lowercase letters, digits and underscores")
        if isinstance(value, float) and not math.isfinite(value):
            raise ValueError("details numbers must be finite")
        if isinstance(value, str):
            if len(value) > MAX_DETAIL_STRING:
                raise ValueError(f"details strings are at most {MAX_DETAIL_STRING} characters")
            if contains_personal_data(value):
                raise ValueError("details must not hold an email or phone number")
    if len(json.dumps(details, separators=(",", ":"), ensure_ascii=False).encode()) > MAX_DETAILS_BYTES:
        raise ValueError(f"details is larger than {MAX_DETAILS_BYTES} bytes")
    return details


class EventBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    occurred_at: AwareDatetime | None = None  # None: the database stamps the insert time
    concept_id: uuid.UUID | None = None
    session_id: uuid.UUID | None = None
    details: dict[str, Scalar] = Field(default_factory=dict)

    @field_validator("details")
    @classmethod
    def _small_flat_and_private(cls, details: dict[str, Scalar]) -> dict[str, Scalar]:
        return check_details(details)


class LessonBlockOpened(EventBase):
    type: Literal["lesson_block_opened"]


class TextSelected(EventBase):
    type: Literal["text_selected"]


class ExplainRequested(EventBase):
    type: Literal["explain_requested"]


class NoteSaved(EventBase):
    type: Literal["note_saved"]


class QuestionAnswered(EventBase):
    type: Literal["question_answered"]


class DiagnosticAnswered(EventBase):
    type: Literal["diagnostic_answered"]


class SessionStarted(EventBase):
    type: Literal["session_started"]


class SessionEnded(EventBase):
    type: Literal["session_ended"]


class ReportFiled(EventBase):
    type: Literal["report_filed"]


class RefresherShown(EventBase):
    type: Literal["refresher_shown"]


class DiagnosisChallenged(EventBase):
    type: Literal["diagnosis_challenged"]


WIDGET_ACTIONS = ("changed_param", "stepped", "rotated", "reset", "finished")
MAX_WIDGET_COUNT = 100_000
_WIDGET_ID = re.compile(r"[a-z0-9][a-z0-9._-]{0,119}")


class WidgetInteracted(EventBase):
    """A learning SIGNAL from an interactive widget. It is not proof of understanding and never changes a
    score or a state. details: widget (widget id), block_id (content id), action (WIDGET_ACTIONS), count (>= 1)."""

    type: Literal["widget_interacted"]

    @field_validator("details")
    @classmethod
    def _widget_details(cls, d: dict[str, Scalar]) -> dict[str, Scalar]:
        if set(d) != {"widget", "block_id", "action", "count"}:
            raise ValueError("details needs exactly widget, block_id, action and count")
        for key in ("widget", "block_id"):
            if not isinstance(d[key], str) or not _WIDGET_ID.fullmatch(d[key]):
                raise ValueError(f"{key} must be a content id")
        if d["action"] not in WIDGET_ACTIONS:
            raise ValueError(f"action is one of {', '.join(WIDGET_ACTIONS)}")
        count = d["count"]
        if isinstance(count, bool) or not isinstance(count, int) or not 1 <= count <= MAX_WIDGET_COUNT:
            raise ValueError(f"count is a whole number from 1 to {MAX_WIDGET_COUNT}")
        return d


NOTES_ACTIONS = ("page_viewed", "slider_moved", "rotated", "tapped", "lens_opened")
MAX_PAGE_SECONDS = 1800  # one report never claims more than 30 minutes on a page
MAX_NOTES_PAGE = 999
_BOOK_ID = re.compile(r"[a-z0-9][a-z0-9._-]{0,79}")


class NotesActivity(EventBase):
    """A learning SIGNAL from a notes book (the 3D notes pages). It is not proof of understanding or attention
    and never changes a score or a state. details: book (the notes file name), page (1-based), action
    (NOTES_ACTIONS) and count. For page_viewed, count is the seconds the page was on screen with the tab visible
    (at most MAX_PAGE_SECONDS); for the other actions it is how many times the student did it."""

    type: Literal["notes_activity"]

    @field_validator("details")
    @classmethod
    def _notes_details(cls, d: dict[str, Scalar]) -> dict[str, Scalar]:
        if set(d) != {"book", "page", "action", "count"}:
            raise ValueError("details needs exactly book, page, action and count")
        if not isinstance(d["book"], str) or not _BOOK_ID.fullmatch(d["book"]):
            raise ValueError("book must be a notes file name")
        page = d["page"]
        if isinstance(page, bool) or not isinstance(page, int) or not 1 <= page <= MAX_NOTES_PAGE:
            raise ValueError(f"page is a whole number from 1 to {MAX_NOTES_PAGE}")
        if d["action"] not in NOTES_ACTIONS:
            raise ValueError(f"action is one of {', '.join(NOTES_ACTIONS)}")
        limit = MAX_PAGE_SECONDS if d["action"] == "page_viewed" else MAX_WIDGET_COUNT
        count = d["count"]
        if isinstance(count, bool) or not isinstance(count, int) or not 1 <= count <= limit:
            raise ValueError(f"count is a whole number from 1 to {limit}")
        return d


QUIZ_TIERS = ("normal", "harder", "very-hard")
MAX_QUIZ_MS = 30 * 60 * 1000  # one answer or one explanation never claims more than 30 minutes
MAX_QUIZ_RUN_MS = 4 * 60 * 60 * 1000
MAX_QUIZ_QUESTIONS = 500
_SLUG = re.compile(r"[a-z0-9][a-z0-9-]{0,79}")


def _whole(value: Scalar, low: int, high: int, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise ValueError(f"{name} is a whole number from {low} to {high}")
    return value


def _slug(value: Scalar, name: str) -> str:
    if not isinstance(value, str) or not _SLUG.fullmatch(value):
        raise ValueError(f"{name} must be a lowercase id with letters, digits and dashes")
    return value


class QuizAnswered(EventBase):
    """One answer in a chapter quiz, written by the server from a finished or abandoned run. A SIGNAL: `correct` is
    reported by the phone (the bank lives in the app), so it never changes a mastery value or a state. Timing is how
    long the student took, never a verdict. details: chapter_id, question_id, tier (QUIZ_TIERS), correct (bool),
    answer_ms (question shown to answer picked, tab visible) and review_ms (answer picked to Next, tab visible)."""

    type: Literal["quiz_answered"]

    @field_validator("details")
    @classmethod
    def _quiz_answer_details(cls, d: dict[str, Scalar]) -> dict[str, Scalar]:
        if set(d) != {"chapter_id", "question_id", "tier", "correct", "answer_ms", "review_ms"}:
            raise ValueError("details needs exactly chapter_id, question_id, tier, correct, answer_ms and review_ms")
        _slug(d["chapter_id"], "chapter_id")
        _slug(d["question_id"], "question_id")
        if d["tier"] not in QUIZ_TIERS:
            raise ValueError(f"tier is one of {', '.join(QUIZ_TIERS)}")
        if not isinstance(d["correct"], bool):
            raise ValueError("correct is true or false")
        _whole(d["answer_ms"], 0, MAX_QUIZ_MS, "answer_ms")
        _whole(d["review_ms"], 0, MAX_QUIZ_MS, "review_ms")
        return d


class QuizFinished(EventBase):
    """A chapter quiz run reached its last question. details: chapter_id, served (questions in the quiz), answered,
    correct (as reported by the phone) and total_ms (whole run, tab visible)."""

    type: Literal["quiz_finished"]

    @field_validator("details")
    @classmethod
    def _quiz_finished_details(cls, d: dict[str, Scalar]) -> dict[str, Scalar]:
        if set(d) != {"chapter_id", "served", "answered", "correct", "total_ms"}:
            raise ValueError("details needs exactly chapter_id, served, answered, correct and total_ms")
        _slug(d["chapter_id"], "chapter_id")
        served = _whole(d["served"], 1, MAX_QUIZ_QUESTIONS, "served")
        answered = _whole(d["answered"], 0, served, "answered")
        _whole(d["correct"], 0, answered, "correct")
        _whole(d["total_ms"], 0, MAX_QUIZ_RUN_MS, "total_ms")
        return d


class DoubtMarked(EventBase):
    """The student marked a line as a doubt. Ids only: never the selected text. details: source (tap or pencil)."""

    type: Literal["doubt_marked"]

    @field_validator("details")
    @classmethod
    def _doubt_details(cls, d: dict[str, Scalar]) -> dict[str, Scalar]:
        if set(d) - {"source"} or d.get("source", "tap") not in ("tap", "pencil", "manual"):
            raise ValueError("details may only hold source: tap, pencil or manual")
        return d


class ShortNoteGenerated(EventBase):
    """A session's short note was built. Counts only: never any text. details: minutes, studied, explained, doubts,
    struggled (how many of each the note holds) and format (json or markdown)."""

    type: Literal["short_note_generated"]

    @field_validator("details")
    @classmethod
    def _short_note_details(cls, d: dict[str, Scalar]) -> dict[str, Scalar]:
        if set(d) != {"minutes", "studied", "explained", "doubts", "struggled", "format"}:
            raise ValueError("details needs exactly minutes, studied, explained, doubts, struggled and format")
        for key in ("minutes", "studied", "explained", "doubts", "struggled"):
            _whole(d[key], 0, 100_000, key)
        if d["format"] not in ("json", "markdown"):
            raise ValueError("format is json or markdown")
        return d


Event = Annotated[
    LessonBlockOpened | TextSelected | ExplainRequested | NoteSaved | QuestionAnswered | DiagnosticAnswered | SessionStarted | SessionEnded | ReportFiled | RefresherShown | DiagnosisChallenged | WidgetInteracted | NotesActivity | QuizAnswered | QuizFinished | DoubtMarked | ShortNoteGenerated,
    Field(discriminator="type"),
]
EVENT_TYPES: tuple[str, ...] = tuple(
    get_args(m.model_fields["type"].annotation)[0] for m in get_args(get_args(Event)[0])
)

# What the browser may report. Everything else is written by the server component that owns the
# action, so a client can not forge an answer or a session.
ClientEvent = Annotated[LessonBlockOpened | TextSelected | RefresherShown | WidgetInteracted | NotesActivity, Field(discriminator="type")]
CLIENT_EVENT_TYPES = frozenset({"lesson_block_opened", "text_selected", "refresher_shown", "widget_interacted", "notes_activity"})

event_adapter: TypeAdapter[Event] = TypeAdapter(Event)
client_event_adapter: TypeAdapter[ClientEvent] = TypeAdapter(ClientEvent)
