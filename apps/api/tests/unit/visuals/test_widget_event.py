"""widget_interacted (PRD 2.15): a learning signal sent by the browser. Never a score."""

import pytest
from pydantic import ValidationError

from events_audit.events import CLIENT_EVENT_TYPES, EVENT_TYPES, client_event_adapter

DETAILS = {"widget": "maths.tangent-explorer", "block_id": "fx.rate.i1", "action": "changed_param", "count": 3}


def test_widget_interacted_is_a_client_signal():
    assert "widget_interacted" in CLIENT_EVENT_TYPES and "widget_interacted" in EVENT_TYPES
    ev = client_event_adapter.validate_python({"type": "widget_interacted", "details": DETAILS})
    assert ev.details["action"] == "changed_param"


@pytest.mark.parametrize("action", ["changed_param", "stepped", "rotated", "reset", "finished"])
def test_whitelisted_actions(action):
    client_event_adapter.validate_python({"type": "widget_interacted", "details": {**DETAILS, "action": action}})


@pytest.mark.parametrize("details", [
    {},
    {**DETAILS, "action": "ran_code"},
    {**DETAILS, "count": 0},
    {**DETAILS, "count": 100001},
    {**DETAILS, "count": "3"},
    {**DETAILS, "count": True},
    {**DETAILS, "widget": "Not A Widget Id!"},
    {**DETAILS, "widget": "<script>"},
    {k: v for k, v in DETAILS.items() if k != "block_id"},
])
def test_bad_details_rejected(details):
    with pytest.raises(ValidationError):
        client_event_adapter.validate_python({"type": "widget_interacted", "details": details})
