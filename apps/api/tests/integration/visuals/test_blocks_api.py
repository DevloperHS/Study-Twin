"""Read API for interactive blocks and the lesson route, through the consent gate."""

import json
import uuid

import pytest
from sqlalchemy import text

LEAKY = ("correct", "option_beliefs", "belief_starts", "explanation", "answer", "numeric_key", ".bel-")
BLOCK_KEYS = {"id", "concept_id", "widget", "params", "caption", "description", "fallback", "reviewed_by_person"}


def paths(ch):
    return [f"/visuals/blocks/{ch.block_id()}", f"/visuals/blocks/{ch.block_id()}/plan",
            f"/visuals/concept-map?chapter_id={ch.slug}", f"/concepts/{ch.concept_id('one')}/lesson"]


def test_every_route_needs_a_token_and_consent(client, make_chapter, person, app_engine):
    ch = make_chapter()
    no_consent = type(person)(client, app_engine, consent=False)
    for path in paths(ch):
        assert client.get(f"/api/v1{path}").status_code == 401
        r = no_consent.get(path)
        assert r.status_code == 403 and r.json()["error"]["code"] == "consent_required", path
        assert person.get(path).status_code == 200, path


def test_an_approved_block_is_returned_with_the_contract_fields_only(make_chapter, person):
    ch = make_chapter(start={"h": 1.5})
    r = person.get(f"/visuals/blocks/{ch.block_id()}")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == BLOCK_KEYS and body["reviewed_by_person"] is True
    assert body["id"] == str(ch.block_id()) and body["concept_id"] == str(ch.concept_id("one"))
    assert body["widget"] == "maths.tangent-explorer" and body["params"] == {"function": "x2", "x": 1.0, "h": 0.5}
    assert body["caption"] and body["description"]
    assert set(body["fallback"]) == {"steps", "image_ref"} and body["fallback"]["steps"]
    raw = r.text
    assert not any(word in raw for word in LEAKY)


@pytest.mark.parametrize("status", ["draft", "checks_passed"])
def test_unapproved_blocks_are_invisible(make_chapter, person, status):
    ch = make_chapter(status=status)
    for path in (f"/visuals/blocks/{ch.block_id()}", f"/visuals/blocks/{ch.block_id()}/plan"):
        r = person.get(path)
        assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


def test_a_pulled_block_disappears(make_chapter, person, owner_engine):
    ch = make_chapter()
    assert person.get(f"/visuals/blocks/{ch.block_id()}").status_code == 200
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE lesson_blocks SET status = 'pulled' WHERE id = :i"), {"i": ch.block_id()})
    assert person.get(f"/visuals/blocks/{ch.block_id()}").status_code == 404


def test_a_block_of_an_unapproved_concept_is_invisible(make_chapter, person, owner_engine):
    ch = make_chapter()
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE concepts SET status = 'draft' WHERE id = :i"), {"i": ch.concept_id("one")})
    assert person.get(f"/visuals/blocks/{ch.block_id()}").status_code == 404


def test_other_blocks_and_junk_ids_are_404_or_422(make_chapter, person, owner_engine):
    ch = make_chapter()
    with owner_engine.begin() as conn:
        text_block = conn.execute(text("SELECT id FROM lesson_blocks WHERE concept_id = :c AND kind = 'text'"),
                                  {"c": ch.concept_id("one")}).scalar()
    assert person.get(f"/visuals/blocks/{text_block}").status_code == 404
    assert person.get(f"/visuals/blocks/{uuid.uuid4()}").status_code == 404
    assert person.get("/visuals/blocks/not-a-uuid").status_code == 422


def test_the_lesson_route_returns_interactive_blocks_in_order_without_keys(make_chapter, person):
    ch = make_chapter(start={"h": 1.5})
    r = person.get(f"/concepts/{ch.concept_id('one')}/lesson")
    assert r.status_code == 200
    blocks = r.json()["blocks"]
    assert [b["kind"] for b in blocks] == ["text", "formula", "diagram", "interactive"]
    assert [b["position"] for b in blocks] == [1, 2, 3, 4]
    interactive = blocks[-1]
    assert interactive["id"] == str(ch.block_id()) and interactive["body"] == interactive["interactive"]["caption"]
    assert set(interactive["interactive"]) == {"widget", "params", "caption", "description", "fallback"}
    assert all(b["interactive"] is None for b in blocks[:-1])
    assert not any(word in r.text for word in LEAKY)
    other = person.get(f"/concepts/{ch.concept_id('two')}/lesson").json()["blocks"]
    assert [b["kind"] for b in other] == ["text", "formula", "diagram"]


def test_a_draft_interactive_block_is_not_in_the_lesson(make_chapter, person, owner_engine):
    ch = make_chapter()
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE lesson_blocks SET status = 'draft', approved_by = NULL WHERE id = :i"),
                     {"i": ch.block_id()})
    kinds = [b["kind"] for b in person.get(f"/concepts/{ch.concept_id('one')}/lesson").json()["blocks"]]
    assert kinds == ["text", "formula", "diagram"]


def test_the_stored_body_is_json_the_student_never_sees_raw(make_chapter, person, owner_engine):
    ch = make_chapter(start={"h": 1.5})
    with owner_engine.begin() as conn:
        stored = conn.execute(text("SELECT body FROM lesson_blocks WHERE id = :i"), {"i": ch.block_id()}).scalar()
    assert json.loads(stored)["belief_starts"]  # kept for code
    lesson = person.get(f"/concepts/{ch.concept_id('one')}/lesson").json()
    assert stored not in json.dumps(lesson)
