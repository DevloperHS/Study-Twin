import threading
import uuid

from sqlalchemy import text

from db.session import ensure_student, resolve_student_id, student_session


def test_first_sign_in_creates_the_student_once(app_engine):
    auth = f"auth-{uuid.uuid4()}"
    first = ensure_student(app_engine, auth)
    assert ensure_student(app_engine, auth) == first == resolve_student_id(app_engine, auth)
    with student_session(app_engine, first) as s:
        assert s.execute(text("SELECT auth_user_id FROM students")).scalars().all() == [auth]


def test_concurrent_first_sign_ins_end_up_with_one_student(app_engine):
    auth = f"auth-{uuid.uuid4()}"
    results: list[uuid.UUID] = []
    threads = [threading.Thread(target=lambda: results.append(ensure_student(app_engine, auth))) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert len(results) == 6 and len(set(results)) == 1
