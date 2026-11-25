import pytest
from sqlalchemy import text

from identity_consent.policy import POLICY_VERSION

ACK = {"policy_version": POLICY_VERSION, "ai_processing_acknowledged": True}


@pytest.fixture
def consented(student):
    student.post("/consent", ACK)
    return student


def test_new_student_has_no_subjects(consented):
    assert consented.get("/subjects").json() == {"subjects": []}


def test_choose_then_change_subjects_later(consented, owner_engine):
    r = consented.put("/subjects", {"subjects": ["Physics", "Maths"]})
    assert r.status_code == 200 and r.json() == {"subjects": ["Physics", "Maths"]}
    assert consented.get("/subjects").json() == {"subjects": ["Physics", "Maths"]}

    assert consented.put("/subjects", {"subjects": ["Biology", "Chemistry", "Maths"]}).status_code == 200
    assert consented.get("/subjects").json() == {"subjects": ["Biology", "Chemistry", "Maths"]}
    with owner_engine.connect() as conn:
        stored = conn.execute(text("SELECT subjects FROM students WHERE id = :i"), {"i": consented.id}).scalar()
    assert stored == ["Biology", "Chemistry", "Maths"]

    assert consented.put("/subjects", {"subjects": []}).json() == {"subjects": []}


@pytest.mark.parametrize("bad", [
    {"subjects": ["History"]},
    {"subjects": ["physics"]},
    {"subjects": ["Physics", "Physics"]},
    {"subjects": "Physics"},
    {},
])
def test_only_the_four_subjects_once_each(consented, bad):
    consented.put("/subjects", {"subjects": ["Chemistry"]})
    r = consented.put("/subjects", bad)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_request"
    assert consented.get("/subjects").json() == {"subjects": ["Chemistry"]}


def test_subjects_belong_to_one_student(consented, other_student):
    other_student.post("/consent", ACK)
    consented.put("/subjects", {"subjects": ["Physics"]})
    assert other_student.get("/subjects").json() == {"subjects": []}


def test_student_id_in_body_or_query_never_changes_whose_subjects_are_set(consented, other_student):
    other_student.post("/consent", ACK)
    victim = other_student.id
    consented.put(f"/subjects?student_id={victim}", {"subjects": ["Biology"], "student_id": str(victim)})
    assert consented.get("/subjects").json() == {"subjects": ["Biology"]}
    assert other_student.get("/subjects").json() == {"subjects": []}
