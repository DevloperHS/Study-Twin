"""The routes, called over real HTTP with real signed tokens."""

import uuid

from learner_model.service import apply_topic_test, record_attempt
from tests.integration.learner_model.conftest import token_for


def _chapter() -> str:
    return f"chapter-{uuid.uuid4().hex[:8]}"


def test_routes_need_a_token(world):
    for path in ("/api/v1/learner/map", f"/api/v1/learner/concepts/{uuid.uuid4()}"):
        no_token = world.client.get(path)
        assert no_token.status_code == 401 and no_token.json()["error"]["code"] == "missing_token"
        forged = world.client.get(path, headers={"Authorization": f"Bearer {token_for('x')}x"})
        assert forged.status_code == 401


def test_routes_need_consent(world):
    s = world.student(consent=False)
    for path in ("/learner/map", f"/learner/concepts/{uuid.uuid4()}"):
        reply = s.get(path)
        assert reply.status_code == 403 and reply.json()["error"]["code"] == "consent_required"


def test_map_json_shape_and_chapter_filter(world):
    s, chapter = world.student(), _chapter()
    chain_rule, fresh = world.concept("Chain Rule", chapter), world.concept("Limits", chapter)
    with s.session() as db:
        apply_topic_test(db, s.id, chain_rule.concept_id, [
            s.attempt(chain_rule, "A", False, 0), s.attempt(chain_rule, "B", False, 0),
            s.attempt(chain_rule, "C", False, 0)])
        record_attempt(db, s.id, s.attempt(chain_rule, "A", True, 1, context="review"))

    reply = s.get("/learner/map", params={"chapter_id": chapter})
    assert reply.status_code == 200
    body = reply.json()
    assert body["chapter_id"] == chapter
    by_name = {c["name"]: c for c in body["concepts"]}
    assert set(by_name) == {"Chain Rule", "Limits"}
    assert set(by_name["Chain Rule"]) == {
        "concept_id", "slug", "name", "subject", "chapter", "mastery", "state", "evidence_count", "wrong_count",
        "provisional", "last_practised_at", "carried_forward", "estimate_confidence", "evidence_note"}
    chain = by_name["Chain Rule"]
    assert chain["concept_id"] == str(chain_rule.concept_id)
    assert (chain["state"], chain["evidence_count"], chain["wrong_count"]) == ("shaky", 4, 3)
    assert chain["carried_forward"] is True and chain["provisional"] is False
    assert chain["evidence_note"] == "Based on 4 answers, 3 of them wrong."
    assert 0 <= chain["mastery"] <= 1
    limits = by_name["Limits"]
    assert (limits["state"], limits["mastery"], limits["last_practised_at"]) == ("not_seen", None, None)

    everything = {c["concept_id"] for c in s.get("/learner/map").json()["concepts"]}
    assert {str(chain_rule.concept_id), str(fresh.concept_id)} <= everything
    assert s.get("/learner/map").json()["chapter_id"] is None
    assert s.get("/learner/map", params={"chapter_id": "no-such-chapter"}).json()["concepts"] == []


def test_concept_detail_shape_and_unknown_concept(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        record_attempt(db, s.id, s.attempt(kit, "C", False))
    world.add_belief(s.id, kit, "hypothesis")

    reply = s.get(f"/learner/concepts/{kit.concept_id}")
    assert reply.status_code == 200
    body = reply.json()
    assert body["concept_id"] == str(kit.concept_id) and body["evidence_count"] == 1 and body["provisional"]
    assert body["beliefs"] == [{"belief_key": "multiply-inner", "hypothesis": "May skip the inner derivative",
                                "status": "hypothesis", "confidence": 0.6, "evidence_count": 0}]

    missing = s.get(f"/learner/concepts/{uuid.uuid4()}")
    assert missing.status_code == 404 and missing.json()["error"]["code"] == "concept_not_found"
    draft = world.concept(status="draft")
    assert s.get(f"/learner/concepts/{draft.concept_id}").status_code == 404
    assert s.get("/learner/concepts/not-a-uuid").status_code == 422


def test_two_students_never_see_each_others_evidence(world):
    a, b, chapter = world.student(), world.student(), _chapter()
    kit = world.concept("Shared", chapter)
    with a.session() as db:
        apply_topic_test(db, a.id, kit.concept_id, [
            a.attempt(kit, "A", False), a.attempt(kit, "B", False), a.attempt(kit, "C", False)])
    world.add_belief(a.id, kit, "confirmed")

    (mine,) = a.get("/learner/map", params={"chapter_id": chapter}).json()["concepts"]
    (theirs,) = b.get("/learner/map", params={"chapter_id": chapter}).json()["concepts"]
    assert mine["evidence_count"] == 3 and mine["carried_forward"]
    assert (theirs["state"], theirs["evidence_count"], theirs["wrong_count"], theirs["carried_forward"]) == (
        "not_seen", 0, 0, False)
    assert b.get(f"/learner/concepts/{kit.concept_id}").json()["beliefs"] == []
    assert world.mastery_rows(b.id) == {}


def test_a_student_id_in_the_request_changes_nothing(world):
    a, b, chapter = world.student(), world.student(), _chapter()
    kit = world.concept("Mine", chapter)
    with a.session() as db:
        record_attempt(db, a.id, a.attempt(kit, "A", False))
    spoofed = b.client.get("/api/v1/learner/map", params={"chapter_id": chapter, "student_id": str(a.id)},
                           headers={**b.headers, "X-Student-Id": str(a.id)})
    (row,) = spoofed.json()["concepts"]
    assert row["evidence_count"] == 0


def test_there_is_no_public_route_that_writes_attempts(world):
    s, kit = world.student(), world.concept()
    body = {"attempt_id": str(uuid.uuid4()), "question_id": str(kit.questions["A"]), "correct": True}
    for method in ("post", "put"):
        for path in ("/learner/attempts", "/learner/map", f"/learner/concepts/{kit.concept_id}"):
            reply = getattr(world.client, method)(f"/api/v1{path}", headers=s.headers, json=body)
            assert reply.status_code in (404, 405)
    assert world.attempt_count(s.id) == 0
