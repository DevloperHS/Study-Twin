import uuid
from datetime import timedelta

import pytest
from sqlalchemy import text

from tests.integration.events_audit.conftest import headers, make_token

S = "/api/v1/sessions"
SESSION_KEYS = {"id", "goal", "planned_minutes", "status", "started_at", "ended_at", "active_seconds",
                "remaining_seconds"}


def start(client, token, **body):
    r = client.post(S, json=body, headers=headers(token))
    assert r.status_code == 201, r.text
    return r.json()


def act(client, token, sid, action, **body):
    return client.post(f"{S}/{sid}/{action}", json=body, headers=headers(token))


def get(client, token, sid):
    r = client.get(f"{S}/{sid}", headers=headers(token))
    assert r.status_code == 200, r.text
    return r.json()


def test_start_returns_an_active_session_with_a_goal(client):
    t = make_token()
    s = start(client, t, goal="Chain rule", planned_minutes=25)
    assert set(s) == SESSION_KEYS  # time running and nothing about attention or focus
    assert (s["goal"], s["planned_minutes"], s["status"]) == ("Chain rule", 25, "active")
    assert s["active_seconds"] == 0 and s["remaining_seconds"] == 1500 and s["ended_at"] is None
    assert start(client, make_token())["planned_minutes"] == 60  # default


@pytest.mark.parametrize("body", [
    {"planned_minutes": 61}, {"planned_minutes": 0}, {"planned_minutes": -5}, {"planned_minutes": "ten"},
    {"goal": "x" * 201}, {"started_at": "2020-01-01T00:00:00+00:00"}, {"client_time": 123}, {"status": "completed"},
])
def test_bad_start_bodies_are_rejected(client, body):
    assert client.post(S, json=body, headers=headers()).status_code == 422


def test_pause_and_resume_use_server_time(client, clock):
    t = make_token()
    sid = start(client, t, planned_minutes=60)["id"]
    clock.advance(minutes=10)
    paused = act(client, t, sid, "pause").json()
    assert paused["status"] == "paused" and paused["active_seconds"] == 600
    clock.advance(minutes=30)  # paused time does not count
    assert get(client, t, sid)["active_seconds"] == 600
    resumed = act(client, t, sid, "resume").json()
    assert resumed["status"] == "active" and resumed["active_seconds"] == 600
    clock.advance(minutes=5)
    assert get(client, t, sid)["active_seconds"] == 900  # live while running
    ended = act(client, t, sid, "end").json()
    assert ended["status"] == "completed" and ended["active_seconds"] == 900
    assert ended["ended_at"] is not None and ended["remaining_seconds"] == 3600 - 900


def test_the_client_cannot_send_a_time(client, clock):
    t = make_token()
    sid = start(client, t)["id"]
    clock.advance(minutes=2)
    for field in ("now", "at", "client_time", "elapsed_seconds", "active_seconds"):
        assert act(client, t, sid, "pause", **{field: 99999}).status_code == 422
    assert get(client, t, sid)["status"] == "active"


def test_running_past_the_plan_completes_at_the_plan(client, clock):
    t = make_token()
    s = start(client, t, planned_minutes=25)
    clock.advance(minutes=90)
    got = get(client, t, s["id"])
    assert got["status"] == "completed" and got["active_seconds"] == 1500 and got["remaining_seconds"] == 0
    assert got["ended_at"][:19] == (clock() - timedelta(minutes=65)).isoformat()[:19]


def test_a_session_can_never_run_longer_than_an_hour(client, clock):
    t = make_token()
    sid = start(client, t, planned_minutes=60)["id"]
    clock.advance(hours=3)
    assert act(client, t, sid, "pause").status_code == 409  # already completed by the clock
    assert get(client, t, sid)["active_seconds"] == 3600


def test_wrong_state_changes_are_409(client):
    t = make_token()
    sid = start(client, t)["id"]
    assert act(client, t, sid, "resume").status_code == 409  # running
    assert act(client, t, sid, "pause").status_code == 200
    assert act(client, t, sid, "pause").status_code == 409  # already paused
    assert act(client, t, sid, "end").status_code == 200
    r = act(client, t, sid, "resume")
    assert r.status_code == 409 and r.json()["error"]["code"] == "invalid_state"


def test_ending_twice_returns_the_same_result(client, clock):
    t = make_token()
    sid = start(client, t)["id"]
    clock.advance(minutes=3)
    first = act(client, t, sid, "end", outcome="interrupted").json()
    clock.advance(minutes=3)
    again = act(client, t, sid, "end").json()
    assert first["status"] == again["status"] == "interrupted"
    assert first["active_seconds"] == again["active_seconds"] == 180


def test_end_outcomes(client):
    t = make_token()
    assert act(client, t, start(client, t)["id"], "end", outcome="completed").json()["status"] == "completed"
    assert act(client, t, start(client, t)["id"], "end", outcome="interrupted").json()["status"] == "interrupted"
    assert act(client, t, start(client, t)["id"], "end", outcome="bored").status_code == 422


def test_starting_a_new_session_interrupts_the_open_one(client, clock):
    t = make_token()
    old = start(client, t)["id"]
    clock.advance(minutes=4)
    new = start(client, t)["id"]
    assert get(client, t, old)["status"] == "interrupted" and get(client, t, old)["active_seconds"] == 240
    current = client.get(f"{S}/current", headers=headers(t)).json()["session"]
    assert current["id"] == new


def test_current_is_null_without_an_open_session(client):
    t = make_token()
    assert client.get(f"{S}/current", headers=headers(t)).json() == {"session": None}
    sid = start(client, t)["id"]
    act(client, t, sid, "end")
    assert client.get(f"{S}/current", headers=headers(t)).json() == {"session": None}


def test_start_and_end_are_recorded_as_events(client):
    t = make_token()
    sid = start(client, t, goal="x1")["id"]
    act(client, t, sid, "end", outcome="interrupted")
    events = client.get("/api/v1/events", headers=headers(t)).json()["events"]
    assert [(e["type"], e["session_id"]) for e in events] == [("session_ended", sid), ("session_started", sid)]
    assert events[0]["details"] == {"outcome": "interrupted", "active_seconds": 0}


def test_rows_are_stored_with_status_and_seconds(client, owner_engine, clock):
    t = make_token()
    sid = start(client, t, goal="rows")["id"]
    clock.advance(minutes=7)
    act(client, t, sid, "end")
    with owner_engine.connect() as c:
        row = c.execute(text("SELECT status, active_seconds, goal, ended_at FROM study_sessions WHERE id=:i"),
                        {"i": sid}).one()
    assert row.status == "completed" and row.active_seconds == 420 and row.goal == "rows" and row.ended_at


def test_one_student_cannot_touch_anothers_session(client):
    a, b = make_token(), make_token()
    sid = start(client, a)["id"]
    for action in ("pause", "resume", "end"):
        r = act(client, b, sid, action)
        assert r.status_code == 404 and r.json()["error"]["code"] == "session_not_found"
    assert client.get(f"{S}/{sid}", headers=headers(b)).status_code == 404
    assert client.get(f"{S}/{uuid.uuid4()}", headers=headers(b)).status_code == 404
    assert get(client, a, sid)["status"] == "active"
    # and cannot attach an event to it
    body = {"idempotency_key": "key-" + uuid.uuid4().hex, "events": [{"type": "text_selected", "session_id": sid}]}
    r = client.post("/api/v1/events", json=body, headers=headers(b))
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_reference"


def test_a_client_event_can_attach_to_your_own_session(client):
    t = make_token()
    sid = start(client, t)["id"]
    body = {"idempotency_key": "key-" + uuid.uuid4().hex, "events": [{"type": "text_selected", "session_id": sid}]}
    assert client.post("/api/v1/events", json=body, headers=headers(t)).status_code == 200


def test_pause_and_resume_work_without_a_body(client):
    t = make_token()
    sid = start(client, t)["id"]
    assert client.post(f"{S}/{sid}/pause", headers=headers(t)).status_code == 200
    assert client.post(f"{S}/{sid}/resume", headers=headers(t)).status_code == 200


def test_token_required(client):
    assert client.post(S, json={}).status_code == 401
    assert client.get(f"{S}/current").status_code == 401
