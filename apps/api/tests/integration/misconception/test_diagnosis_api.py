"""The diagnosis through the real HTTP API: real tokens, real consent gate, real database."""

import re
import uuid

from core.schemas import Confidence
from misconception.beliefs import check_number_mistake, record_belief_pass, record_wrong_option
from misconception.walk import start_root_cause_walk, submit_walk_result

BELIEF = "product-rule-is-product-of-derivatives"
FACT = re.compile(r"\byou (have|hold|believe|think|are wrong)\b|\bmisconception\b", re.I)


def wrong(student, q, belief=BELIEF, confidence=Confidence.CERTAIN, confirmation=False):
    with student.session() as s:
        return record_wrong_option(s, student.id, belief, q, confidence, confirmation)


def test_consent_and_token_are_required(client, make_student):
    assert client.get("/api/v1/diagnosis").status_code == 401
    no_consent = make_student(consent=False)
    resp = no_consent.get("/diagnosis")
    assert resp.status_code == 403 and resp.json()["error"]["code"] == "consent_required"
    assert no_consent.post("/diagnosis/beliefs/%s/challenge" % uuid.uuid4(), {"reason": "x"}).status_code == 403
    assert no_consent.get("/diagnosis/root-cause/%s" % uuid.uuid4()).status_code == 403


def test_empty_diagnosis(student):
    resp = student.get("/diagnosis")
    assert resp.status_code == 200
    assert resp.json() == {"weak_concepts": [], "wrong_beliefs": [], "number_mistakes": []}


def test_belief_shows_status_evidence_confidence_and_hedged_text(student, content):
    concept = content.concept("Product rule")
    q1, q2 = content.question(concept), content.question(concept)
    wrong(student, q1)
    item = student.get("/diagnosis").json()["wrong_beliefs"][0]
    assert item["status"] == "hypothesis" and item["evidence_count"] == 1
    assert item["concept_name"] == "Product rule" and item["kind"] == "belief" and item["can_challenge"]
    assert 0 < item["confidence"] < 1
    assert item["evidence"][0]["question_id"] == str(q1) and item["evidence"][0]["confidence"] == "certain"
    assert "hypothesis" in item["text"] and "evidence" in item["text"]
    wrong(student, q2)
    item = student.get("/diagnosis").json()["wrong_beliefs"][0]
    assert item["status"] == "confirmed" and item["evidence_count"] == 2


def test_no_text_in_any_state_states_a_belief_as_fact(student, content):
    concept = content.concept("Product rule")
    texts = []
    q = [content.question(concept) for _ in range(6)]
    wrong(student, q[0])
    texts.append(student.get("/diagnosis").json()["wrong_beliefs"][0]["text"])
    wrong(student, q[1])
    texts.append(student.get("/diagnosis").json()["wrong_beliefs"][0]["text"])
    with student.session() as s:
        record_belief_pass(s, student.id, BELIEF, q[2])
    texts.append(student.get("/diagnosis").json()["wrong_beliefs"][0]["text"])
    wrong(student, q[3])
    item = student.get("/diagnosis").json()["wrong_beliefs"][0]
    student.post(f"/diagnosis/beliefs/{item['id']}/challenge", {"reason": "no"})
    texts.append(student.get("/diagnosis").json()["wrong_beliefs"][0]["text"])
    assert len(set(texts)) == 4
    for text in texts:
        assert not FACT.search(text), text
        assert re.search(r"\bmay\b|hypothesis|disagree", text), text


def test_weak_concepts_carry_evidence_and_confidence(student, content):
    concept = content.concept("Chain rule", chapter="ch7")
    fine = content.concept("Powers", chapter="ch7")
    qs = [content.question(concept) for _ in range(3)]
    content.mastery(student.id, concept, "shaky", 0.3, 3)
    content.mastery(student.id, fine, "understood", 0.9, 4)
    content.attempt(student.id, qs[0], correct=False)
    content.attempt(student.id, qs[1], correct=False)
    content.attempt(student.id, qs[2], correct=True)
    weak = student.get("/diagnosis").json()["weak_concepts"]
    assert [w["name"] for w in weak] == ["Chain rule"]
    w = weak[0]
    assert w["state"] == "shaky" and w["evidence_count"] == 3 and 0 < w["confidence"] < 1
    assert {e["question_id"] for e in w["evidence"]} == {str(qs[0]), str(qs[1])}  # the wrong ones
    assert "may" in w["text"] and "evidence" in w["text"] and not FACT.search(w["text"])


def test_chapter_filter(student, content):
    c1, c2 = content.concept("One", chapter="ch1"), content.concept("Two", chapter="ch2")
    wrong(student, content.question(c1), "belief-one")
    wrong(student, content.question(c2), "belief-two")
    content.mastery(student.id, c1, "shaky", 0.2, 1)
    content.mastery(student.id, c2, "shaky", 0.2, 1)
    everything = student.get("/diagnosis").json()
    assert len(everything["wrong_beliefs"]) == 2 and len(everything["weak_concepts"]) == 2
    only = student.get("/diagnosis", params={"chapter_id": "ch2"}).json()
    assert [b["belief"] for b in only["wrong_beliefs"]] == ["belief two"]
    assert [w["name"] for w in only["weak_concepts"]] == ["Two"]


def test_number_mistakes_are_listed_apart(student, content):
    concept = content.concept("Units")
    with student.session() as s:
        check_number_mistake(s, student.id, content.question(concept), answer=-5.0, key=5.0)
    body = student.get("/diagnosis").json()
    assert body["wrong_beliefs"] == []
    item = body["number_mistakes"][0]
    assert item["kind"] == "number_mistake" and "sign" in item["belief"] and item["status"] == "hypothesis"


def test_challenge_through_the_api(student, content):
    concept = content.concept("Product rule")
    wrong(student, content.question(concept))
    item = student.get("/diagnosis").json()["wrong_beliefs"][0]
    bad = student.post(f"/diagnosis/beliefs/{item['id']}/challenge", {"reason": ""})
    assert bad.status_code == 422
    resp = student.post(f"/diagnosis/beliefs/{item['id']}/challenge", {"reason": "I guessed that one"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "challenged" and not body["can_challenge"]
    assert body["evidence"][-1] == {**body["evidence"][-1], "kind": "challenge", "reason": "I guessed that one"}
    assert student.get("/diagnosis").json()["wrong_beliefs"][0]["status"] == "challenged"


def test_students_cannot_see_or_challenge_each_others_diagnosis(student, other_student, content):
    concept = content.concept("Product rule")
    q = content.question(concept)
    wrong(student, q)
    content.mastery(student.id, concept, "shaky", 0.2, 1)
    mine = student.get("/diagnosis").json()
    assert len(mine["wrong_beliefs"]) == 1
    assert other_student.get("/diagnosis").json() == {"weak_concepts": [], "wrong_beliefs": [], "number_mistakes": []}
    resp = other_student.post(f"/diagnosis/beliefs/{mine['wrong_beliefs'][0]['id']}/challenge", {"reason": "mine now"})
    assert resp.status_code == 404
    assert student.get("/diagnosis").json()["wrong_beliefs"][0]["status"] == "hypothesis"
    # the other student's own evidence for the same belief is a separate row
    wrong(other_student, q)
    assert len(other_student.get("/diagnosis").json()["wrong_beliefs"]) == 1
    assert student.get("/diagnosis").json()["wrong_beliefs"][0]["evidence_count"] == 1


def fail_twice(student, content, concept):
    for _ in range(2):
        content.attempt(student.id, content.question(concept), correct=False)


def test_root_cause_route_needs_two_failures_and_a_real_concept(student, content):
    a, b = content.concept("A"), content.concept("B")
    content.edge(a, b)
    assert student.get(f"/diagnosis/root-cause/{uuid.uuid4()}").status_code == 404
    resp = student.get(f"/diagnosis/root-cause/{a}")
    assert resp.status_code == 409 and resp.json()["error"]["code"] == "not_failed_twice"


def test_root_cause_walk_over_http_start_resume_and_choose(student, content):
    a, b, c = (content.concept(n) for n in ("Application of derivatives", "Chain rule", "Powers"))
    content.edge(a, b)
    content.edge(b, c)
    fail_twice(student, content, a)
    first = student.get(f"/diagnosis/root-cause/{a}").json()
    assert first["complete"] is False and [p["name"] for p in first["pending"]] == ["Chain rule"]
    assert student.post(f"/diagnosis/root-cause/{a}/choose", {"choice": "carry_on"}).status_code == 409
    with student.session() as s:
        submit_walk_result(s, student.id, uuid.UUID(first["walk_id"]), b, passed=False)
        submit_walk_result(s, student.id, uuid.UUID(first["walk_id"]), c, passed=True)
    done = student.get(f"/diagnosis/root-cause/{a}").json()
    assert done["walk_id"] == first["walk_id"] and done["complete"]
    assert done["root"]["name"] == "Chain rule"
    assert [r["name"] for r in done["chain"]] == ["Application of derivatives", "Chain rule"]
    assert "may come from Chain rule" in done["message"]
    bad = student.post(f"/diagnosis/root-cause/{a}/choose", {"choice": "later"})
    assert bad.status_code == 422
    chosen = student.post(f"/diagnosis/root-cause/{a}/choose", {"choice": "fix_root_now"})
    assert chosen.status_code == 200 and chosen.json()["choice"] == "fix_root_now"
    assert student.get(f"/diagnosis/root-cause/{a}").json()["choice"] == "fix_root_now"


def test_root_cause_of_two_students_is_separate(student, other_student, content):
    a, b = content.concept("A"), content.concept("B")
    content.edge(a, b)
    fail_twice(student, content, a)
    mine = student.get(f"/diagnosis/root-cause/{a}")
    assert mine.status_code == 200
    assert other_student.get(f"/diagnosis/root-cause/{a}").status_code == 409  # they have not failed it
    assert other_student.post(f"/diagnosis/root-cause/{a}/choose", {"choice": "carry_on"}).status_code == 404
    with other_student.session() as s:
        walk = start_root_cause_walk(s, other_student.id, a)
    assert str(walk.walk_id) != mine.json()["walk_id"]
