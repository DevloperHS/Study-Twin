import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

INSUFFICIENT_PRIVILEGE = "42501"
RESTRICT_VIOLATION = "23001"  # raised by the append-only trigger
CHECK_VIOLATION = "23514"


def sqlstate_of(engine, sql: str) -> str:
    with engine.connect() as conn, pytest.raises(DBAPIError) as err:
        conn.execute(text(sql))
    return err.value.orig.sqlstate


def test_app_role_can_append_but_never_change_or_remove_audit_entries(app_engine):
    with app_engine.begin() as conn:
        conn.execute(text("INSERT INTO audit.audit_log (action, details) VALUES ('export', '{\"rows\": 3}')"))
    assert sqlstate_of(app_engine, "UPDATE audit.audit_log SET action = 'erase'") == INSUFFICIENT_PRIVILEGE
    assert sqlstate_of(app_engine, "DELETE FROM audit.audit_log") == INSUFFICIENT_PRIVILEGE


def test_even_the_owner_cannot_rewrite_the_audit_log(owner_engine):
    with owner_engine.begin() as conn:
        conn.execute(text("INSERT INTO audit.audit_log (action) VALUES ('erase')"))
    assert sqlstate_of(owner_engine, "DELETE FROM audit.audit_log") == RESTRICT_VIOLATION
    assert sqlstate_of(owner_engine, "UPDATE audit.audit_log SET action = 'export'") == RESTRICT_VIOLATION


def test_only_export_and_erase_are_valid_actions(app_engine):
    assert sqlstate_of(app_engine, "INSERT INTO audit.audit_log (action) VALUES ('hello')") == CHECK_VIOLATION
