"""Saved notes (US-6): save from a lesson spot, list, read, edit, delete. Real app, real database, no AI needed."""

import uuid

import pytest


def test_save_links_the_note_to_its_lesson_block(student, content):
    block = content.block[("slope", 1)]
    r = student.post("/notes", {"text": "Slope of the tangent is the derivative.", "kind": "explanation",
                                "source_block_id": str(block)})
    assert r.status_code == 201
    note = r.json()
    assert note["source_block_id"] == str(block)
    assert note["concept_id"] == str(content.concept["slope"])  # taken from the block
    assert note["chapter_id"] == str(content.chapter["slope"])
    assert note["text"] == "Slope of the tangent is the derivative."
    assert note["note"] == ""
    assert note["created_at"]


def test_note_kind_follows_the_block_it_came_from(student, content):
    formula = student.save_note("f'(x) = ...", source_block_id=str(content.block[("slope", 2)]), kind="formula")
    assert formula["kind"] == "formula"
    plain = student.save_note("my own words")
    assert plain["kind"] == "explanation"


def test_note_is_saved_even_when_the_ai_is_down(student):
    note = student.save_note("Chain rule: outer times inner.")
    assert note["embedding_status"] == "pending"
    assert note["embedding_pending"] is True
    assert student.get(f"/notes/{note['id']}").json()["embedding_pending"] is True


def test_an_unknown_or_draft_source_block_is_refused(student, content, owner_engine):
    for bad in (uuid.uuid4(), content.block[("secret", 1)]):
        r = student.post("/notes", {"text": "x", "kind": "explanation", "source_block_id": str(bad)})
        assert r.status_code == 422
        assert r.json()["error"]["code"] == "unknown_source"


def test_a_concept_that_does_not_match_the_block_is_refused(student, content):
    r = student.post("/notes", {"text": "x", "kind": "explanation", "concept_id": str(content.concept["velocity"]),
                                "source_block_id": str(content.block[("slope", 1)])})
    assert r.status_code == 422


@pytest.mark.parametrize(
    "body",
    [
        {"text": "", "kind": "explanation"},
        {"text": "x", "kind": "poem"},
        {"kind": "explanation"},
        {"text": "x" * 10001, "kind": "explanation"},
        {"text": "x", "kind": "explanation", "note": "y" * 10001},
    ],
)
def test_bad_notes_are_rejected(student, body):
    assert student.post("/notes", body).status_code == 422


def test_the_student_id_comes_from_the_token_only(student, other_student):
    r = student.post("/notes", {"text": "mine", "kind": "example", "student_id": str(other_student.id)})
    assert r.status_code == 201
    assert student.get(f"/notes/{r.json()['id']}").status_code == 200
    assert other_student.get("/notes").json()["notes"] == []


def test_list_filters_by_concept_and_chapter(student, content):
    a = student.save_note("on slope", source_block_id=str(content.block[("slope", 1)]))
    b = student.save_note("on velocity", source_block_id=str(content.block[("velocity", 1)]))
    c = student.save_note("on nothing")
    everything = student.get("/notes").json()["notes"]
    assert [n["id"] for n in everything] == [c["id"], b["id"], a["id"]]  # newest first
    by_concept = student.get("/notes", params={"concept_id": str(content.concept["slope"])}).json()["notes"]
    assert [n["id"] for n in by_concept] == [a["id"]]
    by_chapter = student.get("/notes", params={"chapter_id": str(content.chapter["velocity"])}).json()["notes"]
    assert [n["id"] for n in by_chapter] == [b["id"]]
    assert student.get("/notes", params={"chapter_id": str(uuid.uuid4())}).json()["notes"] == []


def test_edit_changes_the_text(student):
    note = student.save_note("first draft")
    r = student.patch(f"/notes/{note['id']}", {"text": "second draft", "note": "remember this"})
    assert r.status_code == 200
    assert (r.json()["text"], r.json()["note"]) == ("second draft", "remember this")
    assert student.get(f"/notes/{note['id']}").json()["text"] == "second draft"
    assert student.patch(f"/notes/{note['id']}", {}).status_code == 422


def test_delete_removes_the_note(student):
    note = student.save_note("short lived")
    assert student.delete(f"/notes/{note['id']}").status_code == 204
    assert student.get(f"/notes/{note['id']}").status_code == 404
    assert student.delete(f"/notes/{note['id']}").status_code == 404


def test_nobody_else_can_read_edit_or_delete_a_note(student, other_student):
    note = student.save_note("private thoughts")
    nid = note["id"]
    assert other_student.get(f"/notes/{nid}").status_code == 404
    assert other_student.patch(f"/notes/{nid}", {"text": "hijack"}).status_code == 404
    assert other_student.delete(f"/notes/{nid}").status_code == 404
    assert student.get(f"/notes/{nid}").json()["text"] == "private thoughts"


def test_saving_records_a_note_saved_event_with_the_requested_kind(student, content):
    note = student.save_note("a worked example", kind="example", source_block_id=str(content.block[("slope", 1)]))
    events = student.get("/events").json()["events"]
    saved = [e for e in events if e["type"] == "note_saved"]
    assert len(saved) == 1
    assert saved[0]["concept_id"] == str(content.concept["slope"])
    # No note id in the details: a uuid ending in 12 digits looks like a phone number to the privacy guard,
    # and the event already points at the concept.
    assert saved[0]["details"] == {"kind": "example"}
    assert note["id"] not in str(saved[0])


def test_notes_need_a_token_and_consent(client, make_token):
    assert client.get("/api/v1/notes").status_code == 401
    headers = {"Authorization": f"Bearer {make_token('auth-no-consent')}"}
    assert client.get("/api/v1/notes", headers=headers).status_code == 403
