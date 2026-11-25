"""Typed events: one model per event type from docs/specs/00-overview.md.

Every event has `type`, `occurred_at`, `concept_id`, `session_id` and a small `details` object.
The student id is NOT a field: it comes from the token (or the calling component), never from a body.
"""

from __future__ import annotations

import json
import math
import re
import uuid
from typing import Annotated, Literal, Union, get_args

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, TypeAdapter, field_validator

from llm.privacy import contains_personal_data

MAX_DETAILS_KEYS = 20
MAX_DETAILS_BYTES = 1024  # the database check allows 2048; we are stricter
MAX_DETAIL_STRING = 200

_KEY = re.compile(r"[a-z][a-z0-9_]{0,39}")

Scalar = Union[str, int, float, bool, None]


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


Event = Annotated[
    Union[
        LessonBlockOpened, TextSelected, ExplainRequested, NoteSaved, QuestionAnswered, DiagnosticAnswered,
        SessionStarted, SessionEnded, ReportFiled, RefresherShown, DiagnosisChallenged,
    ],
    Field(discriminator="type"),
]
EVENT_TYPES: tuple[str, ...] = tuple(
    get_args(m.model_fields["type"].annotation)[0] for m in get_args(get_args(Event)[0])
)

# What the browser may report. Everything else is written by the server component that owns the
# action, so a client can not forge an answer or a session.
ClientEvent = Annotated[Union[LessonBlockOpened, TextSelected, RefresherShown], Field(discriminator="type")]
CLIENT_EVENT_TYPES = frozenset({"lesson_block_opened", "text_selected", "refresher_shown"})

event_adapter: TypeAdapter[Event] = TypeAdapter(Event)
client_event_adapter: TypeAdapter[ClientEvent] = TypeAdapter(ClientEvent)
