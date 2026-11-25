import uuid

import pytest
from sqlalchemy import text

from db import config as dbconfig
from tests.integration.events_audit.conftest import headers, make_token

R = "/api/v1/reports"


def file(client, token, **body):
    body = {"target_type": "question", "target_id": str(uuid.uuid4()), "message": "The key looks wrong.", **body}
    return client.post(R, json=body, headers=headers(token))


def test_report_is_stored_with_its_target_and_returns_an_id(client, owner_engine):
    t, target = make_token(), str(uuid.uuid4())
    r = file(client, t, target_type="lesson_block", target_id=target, message="Typo in step 2")
    assert r.status_code == 201
    body = r.json()
    assert set(body) == {"id", "status", "target_type", "target_id", "created_at"}
    assert (body["status"], body["target_type"], body["target_id"]) == ("open", "lesson_block", target)
    with owner_engine.connect() as c:
        row = c.execute(text("SELECT target_type, target_id, message, status, student_id FROM reports WHERE id=:i"),
                        {"i": body["id"]}).one()
    assert (row.target_type, str(row.target_id), row.message, row.status) == ("lesson_block", target, "Typo in step 2", "open")


@pytest.mark.parametrize("target_type", [x for x in dbconfig.REPORT_TARGETS if x != "other"])
def test_every_target_type_with_an_id_is_accepted(client, target_type):
    assert file(client, make_token(), target_type=target_type).status_code == 201


def test_other_needs_no_target(client):
    r = file(client, make_token(), target_type="other", target_id=None, message="The page is slow")
    assert r.status_code == 201 and r.json()["target_id"] is None


@pytest.mark.parametrize("body", [
    {"target_type": "question", "target_id": None},
    {"target_type": "page"},
    {"target_id": "not-a-uuid"},
    {"message": ""},
    {"message": "x" * 2001},
    {"student_id": str(uuid.uuid4())},
    {"status": "resolved"},
])
def test_bad_reports_are_rejected(client, body):
    t = make_token()
    assert file(client, t, **body).status_code == 422
    assert client.get(R, headers=headers(t)).json() == {"reports": []}


def test_a_student_lists_only_their_own_reports_newest_first(client, clock):
    a, b = make_token(), make_token()
    first = file(client, a, message="one").json()["id"]
    clock.advance(seconds=5)
    second = file(client, a, message="two").json()["id"]
    file(client, b, message="other student")
    got = client.get(R, headers=headers(a)).json()["reports"]
    assert [r["id"] for r in got] == [second, first]
    assert {"id", "target_type", "target_id", "message", "status", "outcome", "created_at", "resolved_at"} == set(got[0])
    assert [r["message"] for r in client.get(R, headers=headers(b)).json()["reports"]] == ["other student"]


def test_filing_records_a_report_filed_event_without_the_message(client):
    t = make_token()
    rid = file(client, t, message="secret words here").json()["id"]
    events = client.get("/api/v1/events", headers=headers(t)).json()["events"]
    assert [e["type"] for e in events] == ["report_filed"]
    assert events[0]["details"] == {"report_id": rid, "target_type": "question"}


def test_reports_are_limited_per_day(client):
    t = make_token()
    for _ in range(20):
        assert file(client, t).status_code == 201
    r = file(client, t)
    assert r.status_code == 429 and r.json()["error"]["code"] == "too_many_reports"
    assert file(client, make_token()).status_code == 201  # other students are unaffected


def test_token_required(client):
    assert client.post(R, json={}).status_code == 401
    assert client.get(R).status_code == 401
