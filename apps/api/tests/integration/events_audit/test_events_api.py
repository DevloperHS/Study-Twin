import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from tests.integration.events_audit.conftest import headers, make_token


def batch(events=None, key=None):
    return {"idempotency_key": key or f"key-{uuid.uuid4()}", "events": [{"type": "lesson_block_opened"}] if events is None else events}


def stored(client, token, **params):
    r = client.get("/api/v1/events", headers=headers(token), params=params)
    assert r.status_code == 200
    return r.json()["events"]


def test_batch_is_saved_for_the_signed_in_student(client):
    t = make_token()
    body = batch([{"type": "lesson_block_opened", "details": {"block": "b1"}}, {"type": "text_selected"}])
    r = client.post("/api/v1/events", json=body, headers=headers(t))
    assert r.status_code == 200 and r.json() == {"accepted": 2, "duplicate": False}
    types = [e["type"] for e in stored(client, t)]
    assert types == ["text_selected", "lesson_block_opened"]  # newest first


def test_token_is_required(client):
    assert client.post("/api/v1/events", json=batch()).status_code == 401
    assert client.get("/api/v1/events").status_code == 401


@pytest.mark.parametrize("event", [
    {"type": "made_up"},
    {"type": "question_answered"},  # real type, but the server writes it, not the browser
    {"type": "text_selected", "student_id": str(uuid.uuid4())},
    {"type": "text_selected", "details": {"k": "x" * 500}},
    {"type": "text_selected", "details": {f"k{i}": 1 for i in range(30)}},
    {"type": "text_selected", "occurred_at": "2020-01-01T00:00:00+00:00"},  # far too old
    {"type": "text_selected", "occurred_at": "2999-01-01T00:00:00+00:00"},  # in the future
    {},
])
def test_bad_events_are_rejected_and_nothing_is_saved(client, event):
    t = make_token()
    r = client.post("/api/v1/events", json=batch([{"type": "lesson_block_opened"}, event]), headers=headers(t))
    assert r.status_code == 422 and r.json()["error"]["code"] in {"invalid_request", "invalid_time"}
    assert stored(client, t) == []  # one bad event rejects the whole batch


def test_batch_shape_limits(client):
    h = headers()
    assert client.post("/api/v1/events", json=batch([]), headers=h).status_code == 422
    assert client.post("/api/v1/events", json=batch([{"type": "text_selected"}] * 51), headers=h).status_code == 422
    assert client.post("/api/v1/events", json={"events": [{"type": "text_selected"}]}, headers=h).status_code == 422
    assert client.post("/api/v1/events", json=batch(key="short"), headers=h).status_code == 422
    assert client.post("/api/v1/events", json={**batch(), "student_id": str(uuid.uuid4())}, headers=h).status_code == 422


def test_retried_batch_does_not_duplicate(client):
    t, body = make_token(), batch([{"type": "text_selected"}, {"type": "lesson_block_opened"}])
    first = client.post("/api/v1/events", json=body, headers=headers(t)).json()
    again = client.post("/api/v1/events", json=body, headers=headers(t)).json()
    assert first == {"accepted": 2, "duplicate": False}
    assert again == {"accepted": 2, "duplicate": True}
    assert len(stored(client, t)) == 2


def test_two_simultaneous_retries_save_once(client):
    t, body = make_token(), batch([{"type": "text_selected"}])
    client.get("/api/v1/events", headers=headers(t))  # create the student first
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(lambda _: client.post("/api/v1/events", json=body, headers=headers(t)), range(4)))
    assert [r.status_code for r in results] == [200] * 4
    assert sorted(r.json()["duplicate"] for r in results) == [False, True, True, True]
    assert len(stored(client, t)) == 1


def test_same_key_from_two_students_saves_for_both(client):
    body = batch()
    a, b = make_token(), make_token()
    assert client.post("/api/v1/events", json=body, headers=headers(a)).json()["duplicate"] is False
    assert client.post("/api/v1/events", json=body, headers=headers(b)).json()["duplicate"] is False


def test_a_students_events_are_private(client):
    a, b = make_token(), make_token()
    client.post("/api/v1/events", json=batch(), headers=headers(a))
    assert len(stored(client, a)) == 1
    assert stored(client, b) == []
    # a student id in the query string changes nothing
    assert stored(client, b, student_id=str(uuid.uuid4())) == []


def test_unknown_concept_or_session_is_a_clean_422_and_the_key_stays_usable(client):
    t, key = make_token(), f"key-{uuid.uuid4()}"
    bad = batch([{"type": "text_selected", "session_id": str(uuid.uuid4())}], key)
    r = client.post("/api/v1/events", json=bad, headers=headers(t))
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_reference"
    good = batch([{"type": "text_selected"}], key)
    assert client.post("/api/v1/events", json=good, headers=headers(t)).json() == {"accepted": 1, "duplicate": False}


def test_recent_client_time_is_kept(client, clock):
    t = make_token()
    when = (clock() - timedelta(minutes=30)).isoformat()
    client.post("/api/v1/events", json=batch([{"type": "text_selected", "occurred_at": when}]), headers=headers(t))
    assert stored(client, t)[0]["occurred_at"].startswith(when[:16])


def test_no_route_changes_or_removes_events(client):
    h = headers()
    for method in ("put", "patch", "delete"):
        assert getattr(client, method)("/api/v1/events", headers=h).status_code == 405
        assert getattr(client, method)("/api/v1/events/1", headers=h).status_code == 404


def test_get_limit_is_bounded(client):
    h = headers()
    assert client.get("/api/v1/events", headers=h, params={"limit": 0}).status_code == 422
    assert client.get("/api/v1/events", headers=h, params={"limit": 201}).status_code == 422
