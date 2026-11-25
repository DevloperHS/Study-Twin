"""Property: whatever rows exist and whoever asks, a scoped query returns only the asker's rows,
and a student session pointed at someone else's id returns nothing (both locks, real Postgres)."""

import uuid

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import select, text

from db.models import SavedNote
from db.scope import scoped
from db.session import student_session
from tests.integration.db.test_student_tables import new_student

settings.register_profile("db", max_examples=25, deadline=None,
                          suppress_health_check=[HealthCheck.function_scoped_fixture])


@settings(settings.get_profile("db"))
@given(counts=st.lists(st.integers(0, 3), min_size=2, max_size=4), pick=st.integers(0, 3), other=st.integers(0, 3))
def test_scoped_queries_return_only_the_askers_rows(migrated, app_engine, counts, pick, other):
    with migrated.begin() as conn:
        students = [new_student(conn) for _ in counts]
        for sid, n in zip(students, counts):
            for i in range(n):
                conn.execute(text("INSERT INTO saved_notes (student_id, selected_text) VALUES (:s, :t)"),
                             {"s": sid, "t": f"{sid}-{i}"})
    me = students[pick % len(students)]
    them = students[other % len(students)]
    expected = counts[students.index(me)]

    # Lock 1 alone (owner role has no RLS): the code filter.
    with migrated.connect() as conn:
        rows = conn.execute(scoped(select(SavedNote.student_id), SavedNote, me)).scalars().all()
    assert rows == [me] * expected

    # Lock 2 alone: RLS, with an unscoped query.
    with student_session(app_engine, me) as s:
        assert set(s.scalars(select(SavedNote.student_id))) <= {me}
        assert len(s.scalars(select(SavedNote.id)).all()) == expected

    # Both locks, aimed at someone else's rows: nothing comes back.
    if them != me:
        with student_session(app_engine, me) as s:
            assert s.scalars(scoped(select(SavedNote.id), SavedNote, them)).all() == []


@settings(settings.get_profile("db"))
@given(st.uuids())
def test_unknown_student_sees_nothing(app_engine, migrated, sid):
    with student_session(app_engine, sid) as s:
        assert s.scalars(select(SavedNote.id)).all() == []
    assert isinstance(sid, uuid.UUID)
