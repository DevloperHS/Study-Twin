import uuid

import pytest
from sqlalchemy import delete, select, update

from db.models import Concept, SavedNote, Student
from db.scope import scoped
from db.session import as_uuid


def test_scoped_adds_the_student_filter_to_select_update_delete():
    sid = uuid.uuid4()
    for stmt in (select(SavedNote), update(SavedNote).values(note_text="x"), delete(SavedNote)):
        sql = str(scoped(stmt, SavedNote, sid).compile())
        assert "saved_notes.student_id =" in sql


def test_students_are_scoped_by_their_own_id():
    assert "students.id =" in str(scoped(select(Student), Student, uuid.uuid4()).compile())


def test_content_tables_cannot_be_scoped():
    with pytest.raises(TypeError):
        scoped(select(Concept), Concept, uuid.uuid4())


def test_student_id_must_be_a_uuid_not_a_string():
    with pytest.raises(TypeError):
        scoped(select(SavedNote), SavedNote, "1 OR 1=1")  # type: ignore[arg-type]


def test_as_uuid_rejects_garbage():
    with pytest.raises(ValueError):
        as_uuid("not-a-uuid")
    u = uuid.uuid4()
    assert as_uuid(str(u)) == u
