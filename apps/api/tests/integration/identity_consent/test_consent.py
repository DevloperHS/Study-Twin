import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import text

from identity_consent.policy import POLICY_VERSION

ACK = {"policy_version": POLICY_VERSION, "ai_processing_acknowledged": True}


def stored(owner_engine, student_id):
    with owner_engine.connect() as conn:
        return conn.execute(
            text("SELECT consent_version, consented_at, ai_consent FROM students WHERE id = :i"),
            {"i": student_id},
        ).one()


def test_new_student_sees_the_policy_and_is_not_consented(student):
    body = student.get("/consent").json()
    assert body["consented"] is False and body["consent"] is None
    policy = body["policy"]
    assert policy["version"] == POLICY_VERSION
    assert policy["data_kept"] and all(i["item"] and i["why"] for i in policy["data_kept"])
    assert "Google Gemini" in policy["ai_notice"]
    assert "may be used by Google" in policy["ai_notice"]


def test_recording_consent_stores_version_time_and_ai_notice(student, owner_engine):
    before = datetime.now(UTC)
    r = student.post("/consent", ACK)
    assert r.status_code == 200
    record = r.json()
    assert record["policy_version"] == POLICY_VERSION and record["ai_processing_acknowledged"] is True
    accepted = datetime.fromisoformat(record["accepted_at"])
    assert before - timedelta(seconds=2) <= accepted <= datetime.now(UTC) + timedelta(seconds=2)

    version, consented_at, ai = stored(owner_engine, student.id)
    assert (version, ai) == (POLICY_VERSION, True) and consented_at == accepted

    status = student.get("/consent").json()
    assert status["consented"] is True and status["consent"] == record


def test_consent_opens_the_gate_for_other_components(student):
    assert student.get("/needs-consent").status_code == 403
    student.post("/consent", ACK)
    r = student.get("/needs-consent")
    assert r.status_code == 200 and r.json()["student_id"] == str(student.id)


def test_consent_must_acknowledge_the_ai_notice(student):
    r = student.post("/consent", {**ACK, "ai_processing_acknowledged": False})
    assert r.status_code == 422
    assert student.post("/consent", {"policy_version": POLICY_VERSION}).status_code == 422
    assert student.get("/consent").json()["consented"] is False


def test_consent_to_an_unknown_policy_version_is_refused(student):
    r = student.post("/consent", {**ACK, "policy_version": "1999-01-01"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "policy_version_mismatch"
    assert student.get("/consent").json()["consented"] is False


def test_consenting_again_keeps_the_first_acceptance_time(student):
    first = student.post("/consent", ACK).json()
    assert student.post("/consent", ACK).json() == first


def test_an_older_policy_version_no_longer_counts(student, owner_engine):
    student.post("/consent", ACK)
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE students SET consent_version = 'older' WHERE id = :i"), {"i": student.id})
    assert student.get("/consent").json()["consented"] is False
    assert student.get("/needs-consent").status_code == 403
    student.post("/consent", ACK)
    assert student.get("/needs-consent").status_code == 200


def test_consent_is_per_student(student, other_student):
    student.post("/consent", ACK)
    assert other_student.get("/consent").json()["consented"] is False
    assert other_student.get("/needs-consent").status_code == 403


def test_student_id_in_body_or_query_is_ignored(student, other_student):
    victim = other_student.id
    student.post(f"/consent?student_id={victim}", {**ACK, "student_id": str(victim)})
    assert student.get("/needs-consent").status_code == 200
    assert other_student.get("/consent").json()["consented"] is False
    assert other_student.get("/consent").json()["consent"] is None


def test_unknown_student_id_header_is_ignored(student):
    r = student.client.get("/api/v1/consent", headers={**student.headers, "X-Student-Id": str(uuid.uuid4())})
    assert r.status_code == 200
