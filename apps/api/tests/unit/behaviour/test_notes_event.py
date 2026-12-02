"""notes_activity: a learning signal sent by the browser from a notes book. Never a score."""

import pytest
from pydantic import ValidationError

from events_audit.events import CLIENT_EVENT_TYPES, EVENT_TYPES, client_event_adapter

DETAILS = {"book": "three-d-geometry", "page": 5, "action": "slider_moved", "count": 3}


def test_notes_activity_is_a_client_signal():
    assert "notes_activity" in CLIENT_EVENT_TYPES and "notes_activity" in EVENT_TYPES
    ev = client_event_adapter.validate_python({"type": "notes_activity", "details": DETAILS})
    assert ev.details["action"] == "slider_moved"


@pytest.mark.parametrize("action", ["page_viewed", "slider_moved", "rotated", "tapped", "lens_opened"])
def test_whitelisted_actions(action):
    client_event_adapter.validate_python({"type": "notes_activity", "details": {**DETAILS, "action": action}})


@pytest.mark.parametrize("details", [
    {},
    {**DETAILS, "action": "typed"},
    {**DETAILS, "count": 0},
    {**DETAILS, "count": 100001},
    {**DETAILS, "count": "3"},
    {**DETAILS, "count": True},
    {**DETAILS, "page": 0},
    {**DETAILS, "page": 1000},
    {**DETAILS, "page": 2.5},
    {**DETAILS, "page": True},
    {**DETAILS, "book": "Not A Book!"},
    {**DETAILS, "book": "<script>"},
    {**DETAILS, "x": 1},  # no extra keys: no free text, no coordinates
    {k: v for k, v in DETAILS.items() if k != "page"},
])
def test_bad_details_rejected(details):
    with pytest.raises(ValidationError):
        client_event_adapter.validate_python({"type": "notes_activity", "details": details})


def test_page_viewed_is_seconds_capped_at_thirty_minutes():
    ok = {**DETAILS, "action": "page_viewed", "count": 1800}
    client_event_adapter.validate_python({"type": "notes_activity", "details": ok})
    with pytest.raises(ValidationError):
        client_event_adapter.validate_python({"type": "notes_activity", "details": {**ok, "count": 1801}})
