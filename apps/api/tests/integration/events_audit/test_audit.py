import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from db.session import ensure_student, student_session, system_session
from events_audit import audit


def log_rows(owner_engine, action):
    with owner_engine.connect() as c:
        return c.execute(text("SELECT * FROM events_audit.audit_log WHERE action=:a ORDER BY id"), {"a": action}).mappings().all()


def test_staff_action_is_logged_with_target_and_small_details(owner_engine):
    with Session(owner_engine) as s, s.begin():
        audit(s, actor_kind="staff", actor_ref="staff-07", action="report.pull_target",
              target_type="question", target_id="4f1c0d2e", details={"report_id": "r-1", "reason": "wrong key"})
    (row,) = log_rows(owner_engine, "report.pull_target")
    assert (row["actor_kind"], row["actor_ref"], row["target_type"], row["target_id"]) == (
        "staff", "staff-07", "question", "4f1c0d2e")
    assert row["details"] == {"report_id": "r-1", "reason": "wrong key"} and row["occurred_at"] is not None


def test_the_app_role_can_write_from_a_student_or_system_session(app_engine, owner_engine):
    sid = ensure_student(app_engine, "auth-audit-student")
    with student_session(app_engine, sid) as s:
        audit(s, actor_kind="student", actor_ref="anon-3d9f8a1c", action="data.export")
    with system_session(app_engine) as s:
        audit(s, actor_kind="system", actor_ref="retention-job", action="data.export")
    assert len(log_rows(owner_engine, "data.export")) == 2


@pytest.mark.parametrize("kw", [
    {"actor_kind": "robot"},
    {"actor_ref": "kid@example.com"},  # an email is personal data, not an actor reference
    {"actor_ref": "Jane Doe"},
    {"actor_ref": ""},
    {"action": "Pull Target"},
    {"action": "x" * 65},
    {"target_id": "t" * 65},
    {"details": {"email": "kid@example.com"}},
    {"details": {"phone": "+91 98765 43210"}},
    {"details": {f"k{i}": "v" * 100 for i in range(20)}},
])
def test_bad_or_personal_entries_are_refused_and_nothing_is_written(owner_engine, kw):
    args = {"actor_kind": "staff", "actor_ref": "staff-01", "action": "bad.entry"} | kw
    with Session(owner_engine) as s, s.begin(), pytest.raises(ValueError):
        audit(s, **args)
    assert log_rows(owner_engine, "bad.entry") == []
