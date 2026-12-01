"""The real importer with interactive blocks."""

import json
import uuid

import pytest
from sqlalchemy import text

from content_topic.importer import ContentInvalid, import_tree
from tests.unit.content_topic.builders import edit_json, write_chapter
from tests.unit.visuals.builders import chapter_with_interactive


def block_rows(owner, concept_id):
    with owner.begin() as conn:
        return conn.execute(text("SELECT kind, body, status, approved_by, version FROM lesson_blocks "
                                 "WHERE concept_id = :c AND kind = 'interactive' ORDER BY version"),
                            {"c": concept_id}).all()


def test_the_block_is_stored_as_kind_interactive_with_a_json_body(owner_engine, make_chapter):
    ch = make_chapter(status="draft")
    (row,) = block_rows(owner_engine, ch.concept_id("one"))
    assert row.kind == "interactive" and row.status == "draft" and row.approved_by is None
    body = json.loads(row.body)
    assert body["widget"] == "maths.tangent-explorer" and body["params"]["function"] == "x2"
    assert body["fallback"]["steps"] and body["caption"] and body["description"] and body["belief_starts"] == {}


def test_the_importer_copies_status_from_the_file_and_never_approves(owner_engine, make_chapter):
    draft = make_chapter(status="draft")
    approved = make_chapter(status="approved")
    assert block_rows(owner_engine, draft.concept_id("one"))[0].status == "draft"
    (row,) = block_rows(owner_engine, approved.concept_id("one"))
    assert row.status == "approved" and row.approved_by == "Dr Rao"


def test_importing_twice_changes_nothing(owner_engine, make_chapter, tmp_path):
    ch = make_chapter(status="draft")
    root = tmp_path / "again"
    write_chapter(root, "maths", ch.slug, ch.files)
    again = import_tree(owner_engine, root)
    assert not again.changed and again.unchanged["lesson block"] > 0


def test_changing_an_approved_interactive_block_makes_a_new_draft_version(owner_engine, make_chapter, tmp_path):
    ch = make_chapter(status="approved")
    root = tmp_path / "edit"
    write_chapter(root, "maths", ch.slug, ch.files)
    edit_json(root / "maths" / ch.slug, "lessons",
              lambda d: d["blocks"][-1]["params"].update(x=2.0))
    report = import_tree(owner_engine, root)
    assert report.new_versions["lesson block"] == 1
    old, new = block_rows(owner_engine, ch.concept_id("one"))
    assert (old.status, old.version) == ("approved", 1) and (new.status, new.version) == ("draft", 2)
    assert json.loads(old.body)["params"]["x"] == 1.0 and json.loads(new.body)["params"]["x"] == 2.0


@pytest.mark.parametrize("over", [
    {"widget": "maths.not-built"},
    {"params": {"function": "x2", "x": 50, "h": 0.5}},
    {"params": {"function": "<img src=x onerror=alert(1)>", "x": 1, "h": 0.5}},
    {"caption": "javascript:alert(1)"},
])
def test_invalid_interactive_content_is_refused_and_nothing_is_imported(owner_engine, tmp_path, over):
    slug = f"bad-{uuid.uuid4().hex[:6]}"
    write_chapter(tmp_path, "maths", slug, chapter_with_interactive("maths", slug, {f"{slug}.a": []}, **over))
    with pytest.raises(ContentInvalid):
        import_tree(owner_engine, tmp_path)
    with owner_engine.begin() as conn:
        assert conn.execute(text("SELECT count(*) FROM concepts WHERE chapter = :c"), {"c": slug}).scalar() == 0
