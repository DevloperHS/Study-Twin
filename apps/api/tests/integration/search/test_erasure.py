"""Deleting a student (US-18) removes their notes and vectors, and search stops finding them."""

import uuid

from sqlalchemy import text

from db.session import student_session
from identity_consent import data_rights
from search.erasure import erase_notes
from tests.integration.search.test_embeddings import put_vector


def note_count(owner_engine, student_id) -> int:
    with owner_engine.connect() as conn:
        return conn.execute(text("SELECT count(*) FROM saved_notes WHERE student_id = :s"), {"s": student_id}).scalar()


def test_the_hook_is_registered_with_identity_consent():
    assert erase_notes in data_rights._hooks


def test_the_hook_removes_that_students_notes_and_vectors_only(student, other_student, app_engine, owner_engine):
    mine = student.save_note("erase this narwhal note")
    put_vector(owner_engine, mine["id"])
    other_student.save_note("keep this walrus note")

    with student_session(app_engine, student.id) as session:
        erase_notes(session, student.id)

    assert note_count(owner_engine, student.id) == 0
    assert note_count(owner_engine, other_student.id) == 1
    assert student.get("/notes").json()["notes"] == []  # the student row itself is still there


def test_deleting_the_student_removes_notes_and_they_leave_search(student, other_student, owner_engine):
    note = student.save_note("platypus facts for the exam")
    put_vector(owner_engine, note["id"])
    other_student.save_note("platypus facts for another exam")
    sid = student.id
    assert student.search("platypus")["results"] != []

    r = student.delete("/me")

    assert r.status_code == 200 and r.json()["deleted"] is True
    assert note_count(owner_engine, sid) == 0
    assert student.get(f"/notes/{note['id']}").status_code == 403  # the old token now opens an empty new account
    student.consent()
    assert student.get(f"/notes/{note['id']}").status_code == 404
    assert student.search("platypus")["results"] == []
    assert len(other_student.search("platypus")["results"]) == 1  # nobody else lost anything


def test_deleting_twice_is_fine(student, owner_engine):
    student.save_note("one note")
    assert student.delete("/me").status_code == 200
    assert student.delete("/me").status_code == 200
    assert note_count(owner_engine, student.id) == 0


def test_a_student_id_that_does_not_exist_has_nothing_to_erase(app_engine):
    ghost = uuid.uuid4()
    with student_session(app_engine, ghost) as session:
        erase_notes(session, ghost)  # no error
