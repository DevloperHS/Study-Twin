"""POST /api/v1/explain: refusals and real failure paths. No AI answer is needed here.

The model client points at a port nobody listens on, so an attempted call would be a real connection refused and
would show up as a failed row in ai_calls. A refusal that leaves ai_calls unchanged proves no call was attempted.
"""

import uuid

import pytest
from sqlalchemy import text

from llm import Limits
from tests.integration.explain.conftest import LESSON_TEXT, make_service, unreachable_url

SEL = {"start": 0, "end": 8, "kind": "line"}


def count(engine, sql, **params) -> int:
    with engine.connect() as c:
        return c.execute(text(sql), params).scalar_one()


def events(engine, student_id):
    with engine.connect() as c:
        return c.execute(text("SELECT type FROM learning_events WHERE student_id=:s"), {"s": student_id}).all()


@pytest.fixture
def offline(app_engine, make_client, new_student, owner_engine):
    client = make_client(make_service(app_engine, base_url=unreachable_url()))
    return client, new_student(client), lambda: count(owner_engine, "SELECT count(*) FROM ai_calls")


# ---- what is refused ----------------------------------------------------------------------


@pytest.mark.parametrize("which", ["draft_block", "checks_block", "pulled_block", "in_draft_concept_block"])
def test_unapproved_content_is_never_explained(offline, content, which, owner_engine):
    client, student, calls = offline
    before = calls()
    r = student.explain(getattr(content, which), SEL)
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"
    assert calls() == before and events(owner_engine, student.id) == []


def test_unknown_block_is_404(offline):
    _, student, _ = offline
    assert student.explain(uuid.uuid4(), SEL).status_code == 404


@pytest.mark.parametrize("selection", [
    {"start": 0, "end": 9999, "kind": "line"},
    {"start": 70, "end": 80, "kind": "line"},
    {"start": 5, "end": 5, "kind": "line"},
    {"start": 9, "end": 4, "kind": "line"},
    {"start": 0, "end": 10, "kind": "word"},
    {"start": 0, "end": 8, "kind": "formula"},
    {"term_id": "f7"},
    {"term_id": "not-a-term"},
])
def test_selection_outside_or_wrong_is_refused_before_anything_happens(offline, content, owner_engine, selection):
    _, student, calls = offline
    before = calls()
    r = student.explain(content.text_block, selection)
    assert r.status_code == 422 and r.json()["error"]["code"] in ("selection_invalid", "invalid_request")
    assert calls() == before and events(owner_engine, student.id) == []


def test_diagram_block_cannot_be_explained(offline, content):
    _, student, calls = offline
    before = calls()
    assert student.explain(content.diagram_block, {"start": 0, "end": 4, "kind": "line"}).status_code == 422
    assert calls() == before


def test_unknown_terms_are_refused(offline, content):
    _, student, _ = offline
    assert student.explain(content.text_block, {"term_id": str(content.draft_concept_id)}).status_code == 422
    assert student.explain(content.text_block, {"term_id": str(uuid.uuid4())}).status_code == 422


def test_malformed_requests_are_422(offline, content):
    _, student, _ = offline
    assert student.explain(content.text_block, SEL, mode="grade_me").status_code == 422
    assert student.explain(content.text_block, SEL, level="expert").status_code == 422
    assert student.explain(content.text_block, SEL, student_id=str(student.id)).status_code == 422
    assert student.explain(content.text_block, {**SEL, "term_id": "f0"}).status_code == 422


def test_needs_token_and_consent(offline, content, new_student):
    client, _, calls = offline
    before = calls()
    body = {"block_id": str(content.text_block), "selection": SEL, "mode": "explain"}
    assert client.post("/api/v1/explain", json=body).status_code == 401
    r = new_student(client, consent=False).explain(content.text_block, SEL)
    assert r.status_code == 403 and r.json()["error"]["code"] == "consent_required"
    assert calls() == before


def test_anonymous_id_is_stable_opaque_and_per_student(offline, new_student):
    client, student, _ = offline
    other = new_student(client)
    a = client.service.anon_id(student.id)
    assert a == client.service.anon_id(student.id) and a != client.service.anon_id(other.id)
    assert student.id.hex not in a and len(a) == 41


# ---- fallback on every real failure path ---------------------------------------------------


def _assert_written_lesson(r, lesson_text, reason):
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["fallback"] is True and body["reason"] == reason
    assert body["label"] == "Reviewed by a person" and body["text"] == lesson_text
    assert body["from_cache"] is False and body["has_numbers"] is False


def test_limit_gate_at_zero_falls_back_to_the_written_lesson(app_engine, make_client, new_student, owner_engine, content):
    client = make_client(make_service(app_engine, base_url=unreachable_url(),
                                      limits=Limits(explain_per_student_per_day=0)))
    before = count(owner_engine, "SELECT count(*) FROM ai_calls")
    r = new_student(client).explain(content.text_block, SEL)
    _assert_written_lesson(r, LESSON_TEXT, "limit")
    assert r.json()["source_block_ids"] == [str(content.text_block)]
    assert count(owner_engine, "SELECT count(*) FROM ai_calls") == before  # the gate stopped it first


def test_unreachable_model_falls_back_and_the_call_is_logged(offline, content, owner_engine):
    _, student, calls = offline
    before = count(owner_engine, "SELECT count(*) FROM ai_calls WHERE ok = false")
    _assert_written_lesson(student.explain(content.text_block, SEL), LESSON_TEXT, "unavailable")
    assert count(owner_engine, "SELECT count(*) FROM ai_calls WHERE ok = false") == before + 1
    assert len(events(owner_engine, student.id)) == 2  # the student's request is still recorded


def test_missing_key_falls_back(app_engine, make_client, new_student, content):
    client = make_client(make_service(app_engine))  # no client at all
    _assert_written_lesson(new_student(client).explain(content.text_block, SEL), LESSON_TEXT, "unavailable")


def test_personal_data_in_the_block_is_never_sent(offline, content):
    _, student, calls = offline
    before = calls()
    r = student.explain(content.pii_block, SEL)
    assert r.status_code == 200 and r.json()["fallback"] is True and r.json()["reason"] == "unavailable"
    assert calls() == before  # the guard stopped it before any network call (a refused connection would be logged)
