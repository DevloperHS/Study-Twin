"""Concept map data: approved content graph plus this student's state, through the real routes."""

import pytest
from sqlalchemy import text

from content_topic.ids import chapter_uuid

LEAKY = ("correct", "option_beliefs", "belief", "explanation", "answer", "numeric_key", "approved_by")
NODE_KEYS = {"id", "name", "chapter", "state", "carried_forward", "evidence_count"}


def get_map(person, **params):
    query = "&".join(f"{k}={v}" for k, v in params.items())
    return person.get(f"/visuals/concept-map?{query}")


def node_of(body, concept_id):
    return next(n for n in body["nodes"] if n["id"] == str(concept_id))


GRAPH = {"one": [], "two": ["one"], "three": ["two", "one"]}


def test_a_chapter_map_has_nodes_edges_and_not_seen_for_a_new_student(make_chapter, person):
    ch = make_chapter(GRAPH)
    r = get_map(person, chapter_id=ch.slug)
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"nodes", "edges"} and len(body["nodes"]) == 3
    assert all(set(n) == NODE_KEYS for n in body["nodes"])
    assert {n["state"] for n in body["nodes"]} == {"not_seen"}
    assert all(n["carried_forward"] is False and n["evidence_count"] == 0 for n in body["nodes"])
    expect = {(str(ch.concept_id(p)), str(ch.concept_id(c))) for c, ps in GRAPH.items() for p in ps}
    assert {(e["from"], e["to"]) for e in body["edges"]} == expect
    assert all(set(e) == {"from", "to"} for e in body["edges"])
    assert not any(word in r.text for word in LEAKY)


def test_the_chapter_can_be_named_by_its_uuid(make_chapter, person):
    ch = make_chapter(GRAPH)
    by_slug = get_map(person, chapter_id=ch.slug).json()
    by_uuid = get_map(person, chapter_id=chapter_uuid("maths", ch.slug)).json()
    assert by_uuid == by_slug


def test_the_students_own_state_shows_and_nobody_elses(make_chapter, person, other_person):
    ch = make_chapter(GRAPH)
    person.answer(ch.question_id("one", "A"), correct=False, n=3)
    person.answer(ch.question_id("one", "A"), correct=True)
    mine = node_of(get_map(person, chapter_id=ch.slug).json(), ch.concept_id("one"))
    theirs = node_of(get_map(other_person, chapter_id=ch.slug).json(), ch.concept_id("one"))
    assert mine["state"] == "shaky" and mine["evidence_count"] == 4
    assert theirs["state"] == "not_seen" and theirs["evidence_count"] == 0


def test_carried_forward_is_marked_when_the_topic_test_ended_shaky(make_chapter, person):
    ch = make_chapter(GRAPH)
    for purpose in "ABC":
        person.answer(ch.question_id("one", purpose), correct=False)
    node = node_of(get_map(person, chapter_id=ch.slug).json(), ch.concept_id("one"))
    assert node["state"] == "shaky" and node["carried_forward"] is True


def test_only_approved_concepts_appear(make_chapter, person, owner_engine):
    ch = make_chapter(GRAPH)
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE concepts SET status = 'draft' WHERE id = :i"), {"i": ch.concept_id("three")})
    body = get_map(person, chapter_id=ch.slug).json()
    assert {n["name"] for n in body["nodes"]} == {f"Concept {ch.concepts['one']}", f"Concept {ch.concepts['two']}"}
    assert all(str(ch.concept_id("three")) not in (e["from"], e["to"]) for e in body["edges"])


def test_a_draft_chapter_is_not_found(make_chapter, person):
    ch = make_chapter(GRAPH, status="draft")
    assert get_map(person, chapter_id=ch.slug).status_code == 404
    assert get_map(person, chapter_id=chapter_uuid("maths", ch.slug)).status_code == 404


def test_subject_scope_lists_every_approved_concept_of_the_subject(make_chapter, person):
    a, b = make_chapter({"one": []}), make_chapter({"one": []}, status="draft")
    names = {n["name"] for n in get_map(person, subject="maths").json()["nodes"]}
    assert f"Concept {a.concepts['one']}" in names and f"Concept {b.concepts['one']}" not in names
    assert get_map(person, subject="no-such-subject").json() == {"nodes": [], "edges": []}


def test_a_prerequisite_from_outside_the_chapter_is_a_node_too(make_chapter, person, owner_engine):
    base = make_chapter({"one": []})
    ch = make_chapter({"one": []})
    with owner_engine.begin() as conn:  # link across chapters, as the importer would from the files
        conn.execute(text("INSERT INTO concept_edges (concept_id, prerequisite_id) VALUES (:c, :p)"),
                     {"c": ch.concept_id("one"), "p": base.concept_id("one")})
    body = get_map(person, chapter_id=ch.slug).json()
    assert {n["chapter"] for n in body["nodes"]} == {ch.slug, base.slug}
    assert body["edges"] == [{"from": str(base.concept_id("one")), "to": str(ch.concept_id("one"))}]


@pytest.mark.parametrize("params", [{}, {"chapter_id": ""}])
def test_a_filter_is_required(person, params):
    r = get_map(person, **params)
    assert r.status_code == 422


def test_unknown_chapter_is_404(person):
    assert get_map(person, chapter_id="no-such-chapter").status_code == 404
    assert get_map(person, chapter_id="00000000-0000-4000-8000-000000000000").status_code == 404
