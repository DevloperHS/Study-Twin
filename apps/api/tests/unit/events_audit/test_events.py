import json
import uuid

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st
from pydantic import ValidationError

from db import config as dbconfig
from events_audit.events import (
    CLIENT_EVENT_TYPES,
    EVENT_TYPES,
    MAX_DETAILS_BYTES,
    client_event_adapter,
    event_adapter,
)
from llm.privacy import contains_personal_data

keys = st.from_regex(r"[a-z][a-z0-9_]{0,39}", fullmatch=True)
texts = st.text(max_size=60).filter(lambda s: contains_personal_data(s) is None)
scalars = st.one_of(
    texts, st.integers(-10**9, 10**9), st.floats(allow_nan=False, allow_infinity=False, width=32), st.booleans(), st.none()
)
small_details = st.dictionaries(keys, scalars, max_size=6).filter(
    lambda d: len(json.dumps(d).encode()) <= MAX_DETAILS_BYTES
)
valid_events = st.builds(
    lambda t, d, c, s: {"type": t, "details": d, "concept_id": c and str(c), "session_id": s and str(s)},
    st.sampled_from([t for t in EVENT_TYPES if t not in ("widget_interacted", "notes_activity", "quiz_answered", "quiz_finished", "doubt_marked", "short_note_generated")]),  # they have their own details shape
    small_details, st.none() | st.uuids(), st.none() | st.uuids(),
)


def test_types_match_the_database_list():
    assert set(EVENT_TYPES) == set(dbconfig.EVENT_TYPES)
    assert CLIENT_EVENT_TYPES < set(EVENT_TYPES)


@settings(max_examples=200)
@given(valid_events)
def test_any_valid_event_round_trips(raw):
    event = event_adapter.validate_python(raw)
    again = event_adapter.validate_python(event.model_dump(mode="json"))
    assert again == event
    assert event.type == raw["type"] and event.details == raw["details"]


@settings(max_examples=200)
@given(valid_events, st.text(max_size=30).filter(lambda t: t not in EVENT_TYPES))
def test_any_unknown_type_is_rejected(raw, bad_type):
    with pytest.raises(ValidationError):
        event_adapter.validate_python({**raw, "type": bad_type})


@settings(max_examples=100)
@given(st.sampled_from(EVENT_TYPES), st.integers(21, 60))
def test_too_many_detail_keys_is_rejected(t, n):
    with pytest.raises(ValidationError):
        event_adapter.validate_python({"type": t, "details": {f"k{i}": 1 for i in range(n)}})


@settings(max_examples=100)
@given(st.sampled_from(EVENT_TYPES), st.integers(201, 5000))
def test_a_long_string_is_rejected(t, n):
    with pytest.raises(ValidationError):
        event_adapter.validate_python({"type": t, "details": {"a": "x" * n}})


def test_total_size_cap_applies_even_when_each_part_is_small():
    details = {f"key_{i:02d}": "y" * 100 for i in range(15)}  # 15 x 100 chars: each part legal, sum too big
    with pytest.raises(ValidationError):
        event_adapter.validate_python({"type": "text_selected", "details": details})


@pytest.mark.parametrize("details", [
    {"Bad Key": 1}, {"": 1}, {"nested": {"a": 1}}, {"lst": [1, 2]}, {"n": float("nan")}, {"n": float("inf")},
    {"mail": "kid@example.com"}, {"phone": "+91 98765 43210"},
])
def test_bad_detail_shapes_and_personal_data_are_rejected(details):
    with pytest.raises(ValidationError):
        event_adapter.validate_python({"type": "text_selected", "details": details})


@pytest.mark.parametrize("raw", [
    {"type": "text_selected", "student_id": str(uuid.uuid4())},  # the id never comes from the body
    {"type": "text_selected", "concept_id": "not-a-uuid"},
    {"type": "text_selected", "occurred_at": "2026-01-01T00:00:00"},  # needs a timezone
    {"type": "text_selected", "details": []},
    {"details": {}},
])
def test_other_bad_shapes_are_rejected(raw):
    with pytest.raises(ValidationError):
        event_adapter.validate_python(raw)


def test_clients_can_send_only_client_signals():
    for t in CLIENT_EVENT_TYPES:
        client_event_adapter.validate_python({"type": t})
    for t in set(EVENT_TYPES) - CLIENT_EVENT_TYPES:
        with pytest.raises(ValidationError):
            client_event_adapter.validate_python({"type": t})
