"""Read API: real signed tokens, real FastAPI app, real Postgres connected as the app role."""

import re
import time

import jwt
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from common import auth
from common.errors import install_error_handlers
from content_topic.ids import block_uuid, chapter_uuid, concept_uuid, question_uuid
from content_topic.importer import import_tree
from content_topic.router import router
from content_topic.status import pull_reported_target
from tests.integration.content_topic.conftest import approve_everything
from tests.unit.content_topic.builders import edit_json

SECRET = "test-secret-which-is-long-enough-for-hs256-use"
DIFF, APPS = chapter_uuid("maths", "mini-diff"), chapter_uuid("maths", "mini-apps")


def token(sub="student-1", secret=SECRET) -> str:
    return jwt.encode({"sub": sub, "aud": "authenticated", "exp": int(time.time()) + 3600}, secret, algorithm="HS256")


def hdr(**kw):
    return {"Authorization": f"Bearer {token(**kw)}"}


@pytest.fixture
def make_client(app_engine, monkeypatch):
    monkeypatch.setenv("SUPABASE_JWT_SECRET", SECRET)
    app = FastAPI()
    install_error_handlers(app)
    app.include_router(router)
    app.dependency_overrides[auth.get_engine] = lambda: app_engine
    return TestClient(app)


@pytest.fixture
def client(make_client, owner_engine, content_root):
    """Both fixture chapters imported and approved by 'a person' in the files."""
    approve_everything(content_root)
    import_tree(owner_engine, content_root)
    return make_client


def get(client, path, **kw):
    return client.get(f"/api/v1{path}", headers=hdr(**kw))


ROUTES = ["/subjects/maths/chapters", f"/chapters/{DIFF}", f"/concepts/{concept_uuid('fx.rate')}",
          f"/concepts/{concept_uuid('fx.rate')}/lesson", f"/graph/{DIFF}"]


@pytest.mark.parametrize("path", ROUTES)
def test_every_route_needs_a_valid_token(client, path):
    assert client.get(f"/api/v1{path}").status_code == 401
    bad = client.get(f"/api/v1{path}", headers=hdr(secret="another-secret-that-is-also-long-enough-xx"))
    assert bad.status_code == 401 and bad.json()["error"]["code"] == "invalid_token"


def test_subject_chapter_list(client):
    r = get(client, "/subjects/maths/chapters")
    assert r.status_code == 200
    body = r.json()
    assert body["reviewed_by_person"] is True and body["subject"] == "maths"
    assert body["chapters"] == [
        {"id": str(APPS), "title": "Chapter mini-apps", "concept_count": 2},
        {"id": str(DIFF), "title": "Chapter mini-diff", "concept_count": 3},
    ]
    assert get(client, "/subjects/physics/chapters").json()["chapters"] == []


def test_chapter_overview_with_prerequisites_and_what_it_leads_to(client):
    diff = get(client, f"/chapters/{DIFF}").json()
    assert (diff["covers"], diff["why_it_matters"], diff["leads_to_text"]) == (
        "What it covers.", "Why it matters.", "Where it leads.")
    assert diff["prerequisites"] == [] and diff["reviewed_by_person"] is True
    assert [c["name"] for c in diff["concepts"]] == ["Concept fx.rate", "Concept fx.slope", "Concept fx.chain"]
    assert diff["leads_to"] == [{"chapter_id": str(APPS), "title": "Chapter mini-apps"}]
    apps = get(client, f"/chapters/{APPS}").json()
    assert apps["prerequisites"] == [
        {"concept_id": str(concept_uuid("fx.chain")), "name": "Concept fx.chain", "chapter_id": str(DIFF)},
        {"concept_id": str(concept_uuid("fx.slope")), "name": "Concept fx.slope", "chapter_id": str(DIFF)},
    ]


def test_concept_with_its_prerequisites(client):
    body = get(client, f"/concepts/{concept_uuid('fx.slope')}").json()
    assert body["name"] == "Concept fx.slope" and body["difficulty"] == 2 and body["chapter_id"] == str(DIFF)
    assert body["prerequisites"] == [{"id": str(concept_uuid("fx.rate")), "name": "Concept fx.rate"}]
    assert body["sources"] == [{"title": "Source book for fx.slope", "url": None, "note": None}]


def test_lesson_blocks_in_order_with_kinds(client):
    body = get(client, f"/concepts/{concept_uuid('fx.rate')}/lesson").json()
    assert body["reviewed_by_person"] is True
    blocks = body["blocks"]
    assert [b["position"] for b in blocks] == [1, 2, 3]
    assert [b["kind"] for b in blocks] == ["text", "formula", "diagram"]
    assert blocks[0]["id"] == str(block_uuid("fx.rate.b1", 1)) and blocks[0]["formula_terms"] == ["x^2"]
    assert blocks[1]["body"] == "y = x^2" and blocks[1]["formula_terms"] == ["y = x^2"]
    assert blocks[2]["body"] == "Picture for fx.rate" and blocks[2]["diagram_ref"] == "diagrams/fx.rate.svg"
    assert "chapter_overview" not in {b["kind"] for b in blocks}


def test_graph_has_concepts_and_edges_including_other_chapters(client):
    body = get(client, f"/graph/{APPS}").json()
    ids = {c["id"] for c in body["concepts"]}
    assert ids == {str(concept_uuid(c)) for c in ("fx.max-min", "fx.motion", "fx.chain", "fx.slope")}
    assert {(e["concept_id"], e["prerequisite_id"]) for e in body["edges"]} == {
        (str(concept_uuid("fx.max-min")), str(concept_uuid("fx.chain"))),
        (str(concept_uuid("fx.motion")), str(concept_uuid("fx.slope"))),
    }


def test_drafts_are_invisible(make_client, owner_engine, content_root):
    import_tree(owner_engine, content_root)  # everything draft
    client = make_client
    assert get(client, "/subjects/maths/chapters").json()["chapters"] == []
    for path in ROUTES[1:]:
        r = get(client, path)
        assert r.status_code == 404 and r.json()["error"]["code"] == "not_found", path


def test_only_approved_pieces_show(make_client, owner_engine, content_root):
    """One concept approved in the file, its sibling blocks left as draft."""
    def approve_some(data):
        data["concepts"][0].update(status="approved", approved_by="Dr Rao")
        data.update(status="approved", approved_by="Dr Rao")
    edit_json(content_root / "maths/mini-diff", "chapter", approve_some)
    edit_json(content_root / "maths/mini-diff", "lessons",
              lambda lsn: [b.update(status="approved", approved_by="Dr Rao") for b in lsn["blocks"][:2]])
    import_tree(owner_engine, content_root)
    client = make_client
    assert get(client, "/subjects/maths/chapters").json()["chapters"][0]["concept_count"] == 1
    assert len(get(client, f"/concepts/{concept_uuid('fx.rate')}/lesson").json()["blocks"]) == 2
    assert get(client, f"/concepts/{concept_uuid('fx.slope')}").status_code == 404
    graph = get(client, f"/graph/{DIFF}").json()
    assert [c["name"] for c in graph["concepts"]] == ["Concept fx.rate"] and graph["edges"] == []


def test_a_pulled_block_disappears(client, owner_engine):
    with Session(owner_engine) as s, s.begin():
        pull_reported_target(s, "lesson_block", block_uuid("fx.rate.b2", 1))
    blocks = get(client, f"/concepts/{concept_uuid('fx.rate')}/lesson").json()["blocks"]
    assert [b["position"] for b in blocks] == [1, 3]


def test_the_newest_approved_version_of_a_block_is_the_one_shown(client, owner_engine, content_root):
    def rework(lsn):
        lsn["blocks"][0].update(body="Reworded idea.", version=2)
    edit_json(content_root / "maths/mini-diff", "lessons", rework)
    import_tree(owner_engine, content_root)  # version 2 arrives as approved, version 1 is pulled
    blocks = get(client, f"/concepts/{concept_uuid('fx.rate')}/lesson").json()["blocks"]
    assert blocks[0]["body"] == "Reworded idea." and len(blocks) == 3


def test_no_answer_key_or_belief_leaks_on_any_route(client, owner_engine):
    raw = ""
    for path in ROUTES + [f"/concepts/{concept_uuid(c)}/lesson" for c in ("fx.slope", "fx.chain", "fx.motion")]:
        raw += get(client, path).text
    assert raw
    for word in ("answer", "correct", "belief", "explanation", "option"):
        assert not re.search(word, raw, re.IGNORECASE), word
    assert str(question_uuid("fx.rate.qa", 1)) not in raw


def test_unknown_and_malformed_ids(client):
    assert get(client, f"/concepts/{concept_uuid('nope')}").status_code == 404
    bad = get(client, "/concepts/not-a-uuid")
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "invalid_request"


def test_the_router_has_no_write_routes_and_cannot_reach_staff_functions():
    import content_topic.router as module
    assert {m for r in router.routes for m in r.methods} == {"GET"}
    assert not hasattr(module, "set_item_status") and not hasattr(module, "pull_reported_target")
