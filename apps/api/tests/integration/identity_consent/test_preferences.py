import pytest
from sqlalchemy import text

from identity_consent.policy import POLICY_VERSION
from identity_consent.preferences import effective_question_frequency

ACK = {"policy_version": POLICY_VERSION, "ai_processing_acknowledged": True}
DEFAULT = "after_each_topic"


@pytest.fixture
def consented(student):
    student.post("/consent", ACK)
    return student


def new_session(owner_engine, student_id, status="active") -> str:
    with owner_engine.begin() as conn:
        return str(conn.execute(
            text("INSERT INTO study_sessions (student_id, status) VALUES (:s, :st) RETURNING id"),
            {"s": student_id, "st": status}).scalar())


def set_session_status(owner_engine, session_id, status):
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE study_sessions SET status = :st WHERE id = :i"), {"st": status, "i": session_id})


def prefs(student):
    r = student.get("/preferences")
    assert r.status_code == 200
    return r.json()


def test_default_frequency(consented):
    assert prefs(consented) == {"question_frequency": DEFAULT, "saved_frequency": DEFAULT, "off_until": None}


@pytest.mark.parametrize("value", ["after_few_lines", "after_each_topic", "after_section"])
def test_frequency_is_saved_and_can_change(consented, value):
    r = consented.put("/preferences", {"question_frequency": value})
    assert r.status_code == 200
    assert r.json() == {"question_frequency": value, "saved_frequency": value, "off_until": None}
    assert prefs(consented)["question_frequency"] == value


@pytest.mark.parametrize("bad", [{"question_frequency": "sometimes"}, {"question_frequency": None}, {}])
def test_unknown_frequency_is_refused(consented, bad):
    assert consented.put("/preferences", bad).status_code == 422
    assert prefs(consented)["question_frequency"] == DEFAULT


def test_off_ends_when_the_session_ends(consented, owner_engine, app_engine):
    consented.put("/preferences", {"question_frequency": "after_section"})
    session = new_session(owner_engine, consented.id)

    r = consented.put("/preferences", {"question_frequency": "off"})
    assert r.json()["question_frequency"] == "off" and r.json()["saved_frequency"] == "after_section"
    assert r.json()["off_until"] is not None
    assert prefs(consented)["question_frequency"] == "off"
    assert effective_question_frequency(app_engine, consented.id) == "off"

    set_session_status(owner_engine, session, "paused")
    assert prefs(consented)["question_frequency"] == "off"

    set_session_status(owner_engine, session, "completed")
    assert prefs(consented) == {"question_frequency": "after_section", "saved_frequency": "after_section",
                                "off_until": None}
    assert effective_question_frequency(app_engine, consented.id) == "after_section"

    # a later session does not bring "off" back
    new_session(owner_engine, consented.id)
    assert prefs(consented)["question_frequency"] == "after_section"


def test_off_expires_on_the_servers_clock_even_without_a_session(consented, owner_engine):
    assert consented.put("/preferences", {"question_frequency": "off"}).json()["question_frequency"] == "off"
    with owner_engine.begin() as conn:  # move the expiry into the past, as time passing would
        conn.execute(text(
            "UPDATE students SET preferences = jsonb_set(preferences, '{off,until}', "
            "to_jsonb((now() - interval '1 second')::text)) WHERE id = :i"), {"i": consented.id})
    assert prefs(consented)["question_frequency"] == DEFAULT


def test_the_client_cannot_choose_how_long_off_lasts(consented):
    r = consented.put("/preferences", {"question_frequency": "off", "off_until": "2999-01-01T00:00:00Z",
                                       "session_id": "00000000-0000-0000-0000-000000000000"})
    assert r.json()["question_frequency"] == "off"
    assert r.json()["off_until"].startswith("2999") is False


def test_choosing_a_frequency_again_clears_off(consented, owner_engine):
    new_session(owner_engine, consented.id)
    consented.put("/preferences", {"question_frequency": "off"})
    r = consented.put("/preferences", {"question_frequency": "after_few_lines"})
    assert r.json() == {"question_frequency": "after_few_lines", "saved_frequency": "after_few_lines",
                        "off_until": None}


def test_off_is_linked_to_this_students_session_only(consented, other_student, owner_engine):
    other_student.post("/consent", ACK)
    their_session = new_session(owner_engine, other_student.id)
    consented.put("/preferences", {"question_frequency": "off"})  # no session of their own
    set_session_status(owner_engine, their_session, "completed")
    assert prefs(consented)["question_frequency"] == "off"  # not tied to the other student's session
    assert prefs(other_student)["question_frequency"] == DEFAULT


def test_preferences_are_per_student(consented, other_student):
    other_student.post("/consent", ACK)
    consented.put("/preferences", {"question_frequency": "after_section"})
    assert prefs(other_student)["question_frequency"] == DEFAULT


def test_student_id_in_body_or_query_never_changes_whose_settings_are_set(consented, other_student):
    other_student.post("/consent", ACK)
    victim = other_student.id
    consented.put(f"/preferences?student_id={victim}",
                  {"question_frequency": "after_section", "student_id": str(victim)})
    assert prefs(consented)["question_frequency"] == "after_section"
    assert prefs(other_student)["question_frequency"] == DEFAULT
