"""The real routes: real JWTs, consent gate, student isolation, JSON shapes."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

WHEN = datetime.now(UTC)


def weak(world, sid, name="Chain Rule", chapter=None, days_ago=9, results=(False, False, True, False)):
    chapter = chapter or world.chapter()
    cid = world.concept(name, chapter)
    start = WHEN - timedelta(days=days_ago, hours=len(results))
    world.attempts(sid, cid, list(results), start)
    world.mastery(sid, cid, "shaky", mastery=0.3, evidence=len(results),
                  last_practised_at=WHEN - timedelta(days=days_ago))
    return cid, chapter


ROUTES = [
    ("get", "/revision/due", None),
    ("get", f"/revision/refreshers?concept_id={uuid.uuid4()}&session_id={uuid.uuid4()}", None),
    ("get", "/revision/chapters/Anything", None),
    ("get", f"/revision/why/{uuid.uuid4()}", None),
    ("post", "/revision/review", {"concept_id": str(uuid.uuid4()), "correct": True, "confidence": "certain"}),
]


@pytest.mark.parametrize("method, path, body", ROUTES)
def test_every_route_needs_a_token_and_consent(client, no_consent_student, method, path, body):
    url = f"/api/v1{path}"
    assert getattr(client, method)(url).status_code == 401
    r = getattr(no_consent_student, method)(path, **({"json": body} if body else {}))
    assert (r.status_code, r.json()["error"]["code"]) == (403, "consent_required")


def test_due_returns_items_with_a_reason(student, world):
    cid, chapter = weak(world, student.id)
    r = student.get("/revision/due")
    assert r.status_code == 200
    (item,) = r.json()["items"]
    assert item["concept_id"] == str(cid)
    assert item["reason"].startswith(f"Chain Rule was shaky in {chapter} (3 wrong of 4).")
    assert set(item) == {"concept_id", "name", "chapter", "subject", "state", "recall", "priority", "reason",
                         "due_from", "due_until"}


def test_a_student_id_in_the_request_changes_nothing(student, other_student, world):
    weak(world, other_student.id)
    r = student.get(f"/revision/due?student_id={other_student.id}")
    assert r.json() == {"items": []}
    assert other_student.get("/revision/due").json()["items"]


def test_refreshers_route_shows_chain_rule_and_cap(student, world):
    sid = student.id
    cid, chapter = weak(world, sid)
    topic = world.concept("Application of Derivatives", world.chapter(), prereqs=[cid])
    session_id = world.session(sid)

    r = student.get(f"/revision/refreshers?concept_id={topic}&session_id={session_id}")

    assert r.status_code == 200
    body = r.json()
    assert body["remaining"] == 1
    (ref,) = body["refreshers"]
    assert ref["concept_id"] == str(cid) and ref["kind"] == "lesson_reference"
    assert ref["reason"] == f"Chain Rule was shaky in {chapter} (3 wrong of 4). You need it here."


def test_refreshers_route_rejects_missing_forged_and_foreign_sessions(student, other_student, world):
    sid = student.id
    cid, _ = weak(world, sid)
    topic = world.concept("Topic", world.chapter(), prereqs=[cid])
    assert student.get(f"/revision/refreshers?concept_id={topic}").status_code == 422
    for forged in (uuid.uuid4(), world.session(other_student.id)):
        r = student.get(f"/revision/refreshers?concept_id={topic}&session_id={forged}&max=9")
        assert (r.status_code, r.json()["error"]["code"]) == (404, "session_not_found")
    assert world.events(sid, "refresher_shown") == []


def test_chapter_route(student, other_student, world):
    _, chapter = weak(world, student.id)
    r = student.get(f"/revision/chapters/{chapter}")
    assert r.status_code == 200
    body = r.json()
    assert body["chapter"] == chapter
    assert [c["name"] for c in body["low_mastery"]] == ["Chain Rule"]
    assert body["missed_questions"] == [] or all("stem" in q for q in body["missed_questions"])
    assert other_student.get(f"/revision/chapters/{chapter}").json()["low_mastery"] == []
    assert student.get("/revision/chapters/No such chapter").status_code == 404


def test_why_route(student, other_student, world):
    cid, chapter = weak(world, student.id)
    r = student.get(f"/revision/why/{cid}")
    assert r.status_code == 200
    body = r.json()
    assert body["reason"].startswith(f"Chain Rule was shaky in {chapter} (3 wrong of 4).")
    assert (body["evidence"]["wrong"], body["evidence"]["total"]) == (3, 4)
    assert other_student.get(f"/revision/why/{cid}").status_code == 404
    assert student.get(f"/revision/why/{uuid.uuid4()}").status_code == 404
    assert student.get("/revision/why/not-a-uuid").status_code == 422


def test_review_route_updates_memory_and_clears_the_due_item(student, other_student, world):
    cid, _ = weak(world, student.id)
    assert len(student.get("/revision/due").json()["items"]) == 1

    r = student.post("/revision/review", {"concept_id": str(cid), "correct": True, "confidence": "certain"})

    assert r.status_code == 200
    assert set(r.json()) == {"concept_id", "stability_days", "last_practised", "next_review_at", "recall"}
    assert student.get("/revision/due").json() == {"items": []}
    assert other_student.post(
        "/revision/review", {"concept_id": str(cid), "correct": True, "confidence": "certain"}).status_code == 404


@pytest.mark.parametrize("body", [
    {"concept_id": "nope", "correct": True, "confidence": "certain"},
    {"concept_id": str(uuid.uuid4()), "correct": True, "confidence": "very sure"},
    {"concept_id": str(uuid.uuid4()), "confidence": "certain"},
])
def test_review_route_validates_the_body(student, body):
    r = student.post("/revision/review", body)
    assert (r.status_code, r.json()["error"]["code"]) == (422, "invalid_request")
