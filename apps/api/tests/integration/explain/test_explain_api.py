"""POST /api/v1/explain against real Postgres, real tokens and a real local HTTP model server."""

import itertools
import uuid

import pytest
from sqlalchemy import text

from llm import Limits
from tests.integration.explain.conftest import LESSON_TEXT, make_service, unreachable_url

_offsets = itertools.count(0)


def fresh_span() -> dict:
    """A selection no earlier test used, so a cache miss is guaranteed. Spans of the lesson text."""
    n = next(_offsets) % (len(LESSON_TEXT) - 10)
    return {"start": n, "end": n + 8, "kind": "line"}


def count(engine, sql, **params) -> int:
    with engine.connect() as c:
        return c.execute(text(sql), params).scalar_one()


@pytest.fixture
def setup(app_engine, make_client, new_student, model_server):
    service = make_service(app_engine, base_url=model_server.url)
    client = make_client(service)
    return client, new_student(client), model_server


def test_explains_an_approved_block_and_labels_it(setup, content):
    client, student, server = setup
    r = student.explain(content.text_block, fresh_span())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["label"] == "AI explanation"
    assert body["fallback"] is False and body["from_cache"] is False and body["reason"] is None
    assert body["text"].startswith("Answer 1")
    assert body["has_numbers"] is True
    assert body["source_block_ids"][0] == str(content.text_block)
    assert str(content.second_block) in body["source_block_ids"]  # context the model saw
    assert str(content.draft_block) not in body["source_block_ids"]
    assert len(server.requests) == 1


def test_model_gets_the_lesson_as_source_and_nothing_personal(setup, content, owner_engine):
    client, student, server = setup
    assert student.explain(content.text_block, fresh_span(), mode="steps", level="basic").status_code == 200
    sent = server.prompts[0]
    assert "chain rule" in sent.lower() and "multiply by the derivative" in sent
    assert "nobody approved" not in sent and "not yet by a person" not in sent and "was pulled" not in sent
    for private in (str(student.id), student.auth_user_id, student.id.hex, "@"):
        assert private not in sent
    assert "gemini-3.8-flash" in server.requests[0]["path"]  # MAIN tier
    row = None
    with owner_engine.connect() as c:
        row = c.execute(text("SELECT model, purpose, ok FROM ai_calls ORDER BY id DESC LIMIT 1")).one()
    assert row.purpose == "explain" and row.ok is True and row.model == "gemini-3.8-flash"


def test_second_identical_request_is_a_cache_hit_without_a_model_call(setup, content, new_student):
    client, student, server = setup
    sel = fresh_span()
    first = student.explain(content.text_block, sel).json()
    second = student.explain(content.text_block, sel).json()
    assert second["from_cache"] is True and second["text"] == first["text"] and second["label"] == "AI explanation"
    assert len(server.requests) == 1
    other = new_student(client)  # the cache is shared and generic
    third = other.explain(content.text_block, sel).json()
    assert third["from_cache"] is True and third["text"] == first["text"]
    assert len(server.requests) == 1


def test_mode_level_and_selection_each_get_their_own_answer(setup, content):
    client, student, server = setup
    sel = fresh_span()
    answers = [
        student.explain(content.text_block, sel).json(),
        student.explain(content.text_block, sel, mode="simpler").json(),
        student.explain(content.text_block, sel, mode="example").json(),
        student.explain(content.text_block, sel, level="advanced").json(),
        student.explain(content.text_block, fresh_span()).json(),
    ]
    assert [a["from_cache"] for a in answers] == [False] * 5
    assert len({a["text"] for a in answers}) == 5 and len(server.requests) == 5


def test_events_are_ids_only_and_belong_to_the_student(setup, content, owner_engine, new_student):
    client, student, server = setup
    other = new_student(client)
    sel = fresh_span()
    student.explain(content.text_block, sel, mode="simpler")
    mine = _events(owner_engine, student.id)
    assert [e.type for e in mine] == ["text_selected", "explain_requested"]
    assert all(e.concept_id == content.concept_id for e in mine)
    flat = str([e.details for e in mine])
    assert LESSON_TEXT[sel["start"]:sel["end"]] not in flat
    assert mine[1].details == {"block_id": content.text_block.hex, "mode": "simpler", "level": "standard"}
    assert mine[0].details["start"] == sel["start"] and mine[0].details["selection_kind"] == "line"
    assert _events(owner_engine, other.id) == []  # isolation
    other.explain(content.text_block, sel, mode="simpler")  # a cache hit still records the student's own events
    assert len(_events(owner_engine, other.id)) == 2 and len(_events(owner_engine, student.id)) == 2


def _events(engine, student_id):
    with engine.connect() as c:
        return c.execute(text("SELECT type, details, concept_id FROM learning_events WHERE student_id=:s ORDER BY id"),
                         {"s": student_id}).all()


def test_cache_holds_no_student_data_and_the_ai_writes_no_score(setup, content, owner_engine):
    client, student, server = setup
    student.explain(content.text_block, fresh_span())
    service = client.service
    with owner_engine.connect() as c:
        bodies = " ".join(r[0] for r in c.execute(text("SELECT body || model FROM explanation_cache")))
    for private in (str(student.id), student.id.hex, student.auth_user_id, service.anon_id(student.id)):
        assert private not in bodies
    for table in ("attempts", "mastery_states", "misconceptions", "revision_plans"):
        assert count(owner_engine, f"SELECT count(*) FROM {table} WHERE student_id=:s", s=student.id) == 0


def test_anonymous_id_is_stable_opaque_and_per_student(setup, new_student):
    client, student, _ = setup
    service = client.service
    other = new_student(client)
    a = service.anon_id(student.id)
    assert a == service.anon_id(student.id) and a != service.anon_id(other.id)
    assert student.id.hex not in a and len(a) == 41


# ---- what is refused ----------------------------------------------------------------------


@pytest.mark.parametrize("which", ["draft_block", "checks_block", "pulled_block", "in_draft_concept_block"])
def test_unapproved_content_is_never_explained(setup, content, which):
    client, student, server = setup
    r = student.explain(getattr(content, which), {"start": 0, "end": 5, "kind": "line"})
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"
    assert server.requests == []


def test_unknown_block_is_404(setup):
    client, student, server = setup
    assert student.explain(uuid.uuid4(), {"start": 0, "end": 3, "kind": "line"}).status_code == 404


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
def test_selection_outside_or_wrong_is_refused_before_anything_happens(setup, content, owner_engine, selection):
    client, student, server = setup
    r = student.explain(content.text_block, selection)
    assert r.status_code == 422 and r.json()["error"]["code"] in ("selection_invalid", "invalid_request")
    assert server.requests == [] and _events(owner_engine, student.id) == []


def test_diagram_block_cannot_be_explained(setup, content):
    client, student, server = setup
    r = student.explain(content.diagram_block, {"start": 0, "end": 4, "kind": "line"})
    assert r.status_code == 422 and server.requests == []


def test_malformed_requests_are_422(setup, content):
    client, student, _ = setup
    sel = fresh_span()
    assert student.explain(content.text_block, sel, mode="grade_me").status_code == 422
    assert student.explain(content.text_block, sel, level="expert").status_code == 422
    assert student.explain(content.text_block, sel, student_id=str(student.id)).status_code == 422
    assert student.explain(content.text_block, {**sel, "term_id": "f0"}).status_code == 422


def test_needs_token_and_consent(setup, content, new_student):
    client, student, server = setup
    sel = fresh_span()
    body = {"block_id": str(content.text_block), "selection": sel, "mode": "explain"}
    assert client.post("/api/v1/explain", json=body).status_code == 401
    no_consent = new_student(client, consent=False)
    r = no_consent.explain(content.text_block, sel)
    assert r.status_code == 403 and r.json()["error"]["code"] == "consent_required"
    assert server.requests == []


def test_term_selection_by_formula_and_by_concept(setup, content):
    client, student, server = setup
    r = student.explain(content.text_block, {"term_id": "f0"})
    assert r.status_code == 200 and r.json()["fallback"] is False
    assert "\\frac{dy}{dx}" in server.prompts[0]
    r = student.explain(content.text_block, {"term_id": str(content.prereq_id)})
    assert r.status_code == 200 and "Derivative" in server.prompts[1]
    r = student.explain(content.formula_block, {"term_id": "f0"})
    assert r.status_code == 200
    assert student.explain(content.text_block, {"term_id": str(content.draft_concept_id)}).status_code == 422
    assert student.explain(content.text_block, {"term_id": str(uuid.uuid4())}).status_code == 422


# ---- fallback on every real failure path ---------------------------------------------------


def _assert_written_lesson(r, content_text, reason):
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["fallback"] is True and body["reason"] == reason
    assert body["label"] == "Reviewed by a person" and body["text"] == content_text
    assert body["from_cache"] is False


def test_limit_gate_at_zero_falls_back_to_the_written_lesson(app_engine, make_client, new_student, model_server, content):
    service = make_service(app_engine, base_url=model_server.url, limits=Limits(explain_per_student_per_day=0))
    client = make_client(service)
    r = new_student(client).explain(content.text_block, fresh_span())
    _assert_written_lesson(r, LESSON_TEXT, "limit")
    assert r.json()["source_block_ids"] == [str(content.text_block)]
    assert model_server.requests == []


def test_a_cache_hit_is_served_even_when_the_student_is_over_the_limit(app_engine, make_client, new_student,
                                                                      model_server, content):
    sel = fresh_span()
    warm = make_client(make_service(app_engine, base_url=model_server.url))
    assert new_student(warm).explain(content.text_block, sel).json()["from_cache"] is False
    capped = make_client(make_service(app_engine, base_url=model_server.url,
                                      limits=Limits(explain_per_student_per_day=0)))
    r = new_student(capped).explain(content.text_block, sel).json()
    assert r["from_cache"] is True and r["fallback"] is False


def test_daily_limit_counts_per_student(app_engine, make_client, new_student, model_server, content):
    client = make_client(make_service(app_engine, base_url=model_server.url,
                                      limits=Limits(explain_per_student_per_day=2)))
    a, b = new_student(client), new_student(client)
    results = [a.explain(content.text_block, fresh_span()).json() for _ in range(3)]
    assert [r["fallback"] for r in results] == [False, False, True] and results[2]["reason"] == "limit"
    assert b.explain(content.text_block, fresh_span()).json()["fallback"] is False


def test_unreachable_model_falls_back_and_the_call_is_logged(app_engine, make_client, new_student, owner_engine, content):
    client = make_client(make_service(app_engine, base_url=unreachable_url()))
    before = count(owner_engine, "SELECT count(*) FROM ai_calls WHERE ok = false")
    r = new_student(client).explain(content.text_block, fresh_span())
    _assert_written_lesson(r, LESSON_TEXT, "unavailable")
    assert count(owner_engine, "SELECT count(*) FROM ai_calls WHERE ok = false") == before + 1


def test_server_error_falls_back_unavailable_and_nothing_is_cached(app_engine, make_client, new_student,
                                                                  model_server, content):
    model_server.status = 500
    client = make_client(make_service(app_engine, base_url=model_server.url))
    student, sel = new_student(client), fresh_span()
    _assert_written_lesson(student.explain(content.text_block, sel), LESSON_TEXT, "unavailable")
    model_server.status = 200
    again = student.explain(content.text_block, sel).json()
    assert again["fallback"] is False and again["from_cache"] is False


def test_provider_rate_limit_counts_as_limit(app_engine, make_client, new_student, model_server, content):
    model_server.status = 429
    client = make_client(make_service(app_engine, base_url=model_server.url))
    r = new_student(client).explain(content.text_block, fresh_span())
    _assert_written_lesson(r, LESSON_TEXT, "limit")


def test_missing_key_falls_back(app_engine, make_client, new_student, content):
    service = make_service(app_engine)  # no client at all
    r = new_student(make_client(service)).explain(content.text_block, fresh_span())
    _assert_written_lesson(r, LESSON_TEXT, "unavailable")


def test_personal_data_in_the_block_is_never_sent(app_engine, make_client, new_student, model_server, owner_engine, content):
    client = make_client(make_service(app_engine, base_url=model_server.url))
    calls = count(owner_engine, "SELECT count(*) FROM ai_calls")
    r = new_student(client).explain(content.pii_block, {"start": 0, "end": 8, "kind": "line"})
    assert r.status_code == 200 and r.json()["fallback"] is True and r.json()["reason"] == "unavailable"
    assert model_server.requests == []  # the guard stopped it before any network call
    assert count(owner_engine, "SELECT count(*) FROM ai_calls") == calls
