"""Export and delete (US-18) against the real database, with two real students."""

import json
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from identity_consent.data_rights import (
    delete_student_everywhere,
    register_erasure_hook,
    unregister_erasure_hook,
)
from identity_consent.policy import POLICY_VERSION

ACK = {"policy_version": POLICY_VERSION, "ai_processing_acknowledged": True}


@pytest.fixture(scope="module")
def student_tables(owner_engine) -> list[str]:
    """Every table that belongs to a student, read from the database itself."""
    with owner_engine.connect() as conn:
        rows = conn.execute(text(
            "SELECT DISTINCT table_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND column_name = 'student_id'")).scalars().all()
    return sorted([*rows, "students"])


@pytest.fixture(scope="module")
def content(owner_engine) -> dict:
    with owner_engine.begin() as conn:
        concept = conn.execute(text(
            "INSERT INTO concepts (slug, subject, chapter, name, difficulty, sources, status, approved_by) "
            "VALUES (:s, 'maths', 'derivatives', 'Chain Rule', 2, '[{\"title\":\"NCERT\"}]', 'approved', 'r') "
            "RETURNING id"), {"s": f"c-{uuid.uuid4()}"}).scalar()
        question = conn.execute(text(
            "INSERT INTO questions (concept_id, purpose, kind, stem, options, version, status, approved_by) "
            "VALUES (:c, 'A', 'mcq', 'stem', "
            "'[{\"id\":\"a\",\"text\":\"1\"},{\"id\":\"b\",\"text\":\"2\"},{\"id\":\"c\",\"text\":\"3\"},{\"id\":\"d\",\"text\":\"4\"}]', "
            "1, 'approved', 'r') RETURNING id"), {"c": concept}).scalar()
    return {"concept": concept, "question": question}


def fill_every_table(owner_engine, content, student) -> str:
    """One row in every student table for `student`. Returns a secret marker only they own."""
    sid, marker = student.id, f"secret-{uuid.uuid4()}"
    p = {"s": sid, "c": content["concept"], "q": content["question"], "m": marker}
    with owner_engine.begin() as conn:
        p["sess"] = conn.execute(text("INSERT INTO study_sessions (student_id, goal) VALUES (:s, :m) RETURNING id"), p).scalar()
        conn.execute(text("INSERT INTO attempts (student_id, question_id, question_version, session_id, response, is_correct, score) "
                          "VALUES (:s, :q, 1, :sess, CAST(:resp AS jsonb), true, 1)"),
                     {**p, "resp": json.dumps({"note": marker})})
        conn.execute(text("INSERT INTO mastery_states (student_id, concept_id, mastery, evidence_count, state) "
                          "VALUES (:s, :c, 0.5, 1, 'shaky')"), p)
        conn.execute(text("INSERT INTO misconceptions (student_id, concept_id, belief_key, belief, hypothesis) "
                          "VALUES (:s, :c, 'k', :m, 'h')"), p)
        conn.execute(text("INSERT INTO revision_plans (student_id, concept_id, due_from, due_until, reason) "
                          "VALUES (:s, :c, now(), now(), :m)"), p)
        conn.execute(text("INSERT INTO reports (student_id, target_type, message) VALUES (:s, 'other', :m)"), p)
        conn.execute(text("INSERT INTO learning_events (student_id, type, session_id, details) "
                          "VALUES (:s, 'session_started', :sess, CAST(:d AS jsonb))"),
                     {**p, "d": json.dumps({"note": marker})})
        conn.execute(text("INSERT INTO saved_notes (student_id, selected_text, note_text, embedding) "
                          "VALUES (:s, :m, 'my note', CAST(:v AS vector))"),
                     {**p, "v": "[" + ",".join(["0.1"] * 768) + "]"})
    return marker


def count(owner_engine, table: str, student_id) -> int:
    column = "id" if table == "students" else "student_id"
    with owner_engine.connect() as conn:
        return conn.execute(text(f"SELECT count(*) FROM {table} WHERE {column} = :s"), {"s": student_id}).scalar()


def audit_entries(owner_engine, action: str) -> list[dict]:
    with owner_engine.connect() as conn:
        rows = conn.execute(text("SELECT details FROM audit.audit_log WHERE action = :a ORDER BY id"), {"a": action})
        return [r[0] for r in rows]


@pytest.fixture
def two_students(student, other_student, owner_engine, content):
    student.post("/consent", ACK)
    other_student.post("/consent", ACK)
    student.put("/subjects", {"subjects": ["Physics"]})
    other_student.put("/subjects", {"subjects": ["Biology"]})
    mine = fill_every_table(owner_engine, content, student)
    theirs = fill_every_table(owner_engine, content, other_student)
    return student, other_student, mine, theirs


# ---------------------------------------------------------------- export


def test_export_has_every_student_table_and_only_my_rows(two_students, student_tables):
    me, them, mine, theirs = two_students
    r = me.get("/me/export")
    assert r.status_code == 200
    body = r.json()
    assert set(body["tables"]) == set(student_tables) | {"events_audit.event_batches", "events_audit.session_clock"}
    assert body["exported_at"]
    for table, rows in body["tables"].items():
        if not table.startswith("events_audit."):
            assert len(rows) == 1, table
    text_out = json.dumps(body)
    assert mine in text_out
    for leak in (theirs, str(them.id), them.auth_user_id, "Biology"):
        assert leak not in text_out
    student_row = body["tables"]["students"][0]
    assert student_row["id"] == str(me.id) and student_row["subjects"] == ["Physics"]
    assert student_row["consent_version"] == POLICY_VERSION


def test_export_leaves_out_derived_search_and_vector_columns(two_students):
    note = two_students[0].get("/me/export").json()["tables"]["saved_notes"][0]
    assert "embedding" not in note and "search_vector" not in note
    assert note["note_text"] == "my note"


def test_export_of_a_new_student_is_just_their_own_empty_account(student, student_tables):
    body = student.get("/me/export").json()
    expected = {t: int(t == "students") for t in student_tables} | {"events_audit.event_batches": 0, "events_audit.session_clock": 0}
    assert {t: len(rows) for t, rows in body["tables"].items()} == expected


def test_export_needs_no_consent(student):
    assert student.get("/me/export").status_code == 200


def test_export_is_audited_without_personal_data(two_students, owner_engine):
    me = two_students[0]
    before = len(audit_entries(owner_engine, "export"))
    me.get("/me/export")
    entries = audit_entries(owner_engine, "export")
    assert len(entries) == before + 1
    assert entries[-1]["rows"]["learning_events"] == 1
    with owner_engine.connect() as conn:
        everything = json.dumps(conn.execute(text("SELECT to_jsonb(a) FROM audit.audit_log a")).scalars().all())
    assert str(me.id) not in everything and me.auth_user_id not in everything


def test_student_id_in_query_does_not_export_someone_else(two_students):
    me, them, _, theirs = two_students
    body = me.get(f"/me/export?student_id={them.id}").json()
    assert body["tables"]["students"][0]["id"] == str(me.id)
    assert theirs not in json.dumps(body)


# ---------------------------------------------------------------- delete


def test_delete_wipes_every_row_of_mine_and_nobody_elses(two_students, owner_engine, student_tables):
    me, them, _, _ = two_students
    my_id, their_id = me.id, them.id
    their_counts = {t: count(owner_engine, t, their_id) for t in student_tables}
    assert all(c == 1 for c in their_counts.values())

    r = me.delete("/me")
    assert r.status_code == 200
    body = r.json()
    assert body["deleted"] is True and body["deleted_at"]
    assert body["rows_deleted"]["students"] == 1 and body["rows_deleted"]["saved_notes"] == 1
    assert set(body["rows_deleted"]) == set(student_tables)

    assert {t: count(owner_engine, t, my_id) for t in student_tables} == dict.fromkeys(student_tables, 0)
    assert {t: count(owner_engine, t, their_id) for t in student_tables} == their_counts


def test_delete_is_audited_without_personal_data(two_students, owner_engine):
    me = two_students[0]
    my_id = me.id
    before = len(audit_entries(owner_engine, "erase"))
    me.delete("/me")
    entries = audit_entries(owner_engine, "erase")
    assert len(entries) == before + 1 and entries[-1]["rows"]["students"] == 1
    with owner_engine.connect() as conn:
        everything = json.dumps(conn.execute(text("SELECT to_jsonb(a) FROM audit.audit_log a")).scalars().all())
    assert str(my_id) not in everything and me.auth_user_id not in everything


def test_deleting_twice_is_fine_and_touches_nobody_else(two_students, owner_engine, student_tables):
    me, them, _, _ = two_students
    their_id = them.id
    assert me.delete("/me").status_code == 200
    again = me.delete("/me")
    assert again.status_code == 200 and again.json()["deleted"] is True
    assert {t: count(owner_engine, t, their_id) for t in student_tables} == dict.fromkeys(student_tables, 1)


def test_the_old_token_after_delete_makes_a_fresh_empty_student(two_students, student_tables):
    me, _, mine, _ = two_students
    old_id = me.id
    me.delete("/me")
    assert me.get("/consent").json()["consented"] is False
    assert me.get("/needs-consent").status_code == 403
    body = me.get("/me/export").json()
    assert body["tables"]["students"][0]["id"] != str(old_id)
    assert mine not in json.dumps(body)
    expected = {t: int(t == "students") for t in student_tables} | {"events_audit.event_batches": 0, "events_audit.session_clock": 0}
    assert {t: len(rows) for t, rows in body["tables"].items()} == expected


def test_delete_needs_no_consent(student):
    assert student.delete("/me").status_code == 200


def test_student_id_in_query_or_body_never_deletes_someone_else(two_students, owner_engine):
    me, them, _, _ = two_students
    their_id = them.id
    r = me.client.request("DELETE", f"/api/v1/me?student_id={their_id}", headers=me.headers,
                          json={"student_id": str(their_id)})
    assert r.status_code == 200
    assert count(owner_engine, "students", their_id) == 1 and count(owner_engine, "saved_notes", their_id) == 1


# ---------------------------------------------------------------- erasure hooks


def test_other_components_can_erase_their_own_data_through_a_hook(two_students, app_engine):
    me = two_students[0]
    my_id, seen = me.id, []

    def search_index_hook(session, student_id):
        # inside the delete transaction: the student's rows are still there to read
        seen.append((student_id, session.execute(text("SELECT count(*) FROM saved_notes")).scalar()))

    register_erasure_hook(search_index_hook)
    try:
        report = delete_student_everywhere(app_engine, my_id)
    finally:
        unregister_erasure_hook(search_index_hook)
    assert seen == [(my_id, 1)]  # called once, for this student, and RLS showed only their note
    assert report["students"] == 1


def test_a_failing_hook_stops_the_delete_and_keeps_everything(two_students, client, owner_engine, student_tables):
    me = two_students[0]
    my_id = me.id

    def broken(session, student_id):
        raise RuntimeError("index is down")

    register_erasure_hook(broken)
    try:
        safe_client = TestClient(client.app, raise_server_exceptions=False)
        r = safe_client.delete("/api/v1/me", headers=me.headers)
    finally:
        unregister_erasure_hook(broken)
    assert r.status_code == 500
    assert all(count(owner_engine, t, my_id) == 1 for t in student_tables)
    assert me.delete("/me").status_code == 200  # works once the hook is gone
    assert all(count(owner_engine, t, my_id) == 0 for t in student_tables)


def test_export_includes_my_events_audit_rows_and_only_mine(two_students):
    """The events_audit schema (event batches, study-timer clock) is personal data too."""
    me, them, _, _ = two_students
    for who in (me, them):
        assert who.post("/events", {"idempotency_key": f"batch-{who.id}"[:40], "events": [
            {"type": "lesson_block_opened", "details": {}}]}).status_code in (200, 201)
    body = me.get("/me/export").json()
    batches = body["tables"]["events_audit.event_batches"]
    assert [b["idempotency_key"] for b in batches] == [f"batch-{me.id}"[:40]]
    assert str(them.id) not in json.dumps(body["tables"]["events_audit.event_batches"])


def test_delete_also_deletes_the_supabase_account_when_configured(student, monkeypatch):
    from identity_consent import auth_account

    calls = []

    def fake_delete(url, headers, timeout):
        calls.append((url, headers["Authorization"]))
        return type("R", (), {"status_code": 200})()

    monkeypatch.setattr(auth_account.httpx, "delete", fake_delete)
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-key")
    assert student.delete("/me").status_code == 200
    assert calls == [(f"https://example.supabase.co/auth/v1/admin/users/{student.auth_user_id}", "Bearer service-key")]


def test_delete_works_without_supabase_admin_settings(student, monkeypatch):
    from identity_consent import auth_account

    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.setattr(auth_account.httpx, "delete", lambda *a, **k: (_ for _ in ()).throw(AssertionError("called")))
    assert student.delete("/me").status_code == 200


def test_a_failing_supabase_delete_does_not_fail_the_request(student, monkeypatch):
    from identity_consent import auth_account

    def boom(*a, **k):
        raise auth_account.httpx.ConnectError("down")

    monkeypatch.setattr(auth_account.httpx, "delete", boom)
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-key")
    assert student.delete("/me").status_code == 200
