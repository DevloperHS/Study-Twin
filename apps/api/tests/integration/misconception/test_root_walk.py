"""Root-cause walk (PRD 2.6): state kept in the database, at most 3 levels, resumes after a restart."""

import uuid

import pytest
from sqlalchemy import text

from common.errors import ApiError
from db.session import student_session
from misconception.walk import (
    choose_root_cause_action,
    failed_twice,
    get_walk,
    start_root_cause_walk,
    submit_walk_result,
)


def chain(content, names):
    """A -> B -> C ... where each concept depends on the next. Returns the ids in order."""
    ids = [content.concept(n) for n in names]
    for a, b in zip(ids, ids[1:]):
        content.edge(a, b)
    return ids


def start(student, concept, engine=None):
    with student_session(engine or student.engine, student.id) as s:
        return start_root_cause_walk(s, student.id, concept)


def submit(student, walk, concept, passed, engine=None):
    with student_session(engine or student.engine, student.id) as s:
        return submit_walk_result(s, student.id, walk.walk_id, concept, passed)


def ids(refs):
    return [r.concept_id for r in refs]


def test_walk_never_goes_below_three_levels_and_names_the_deepest_failure(student, content):
    a, b, c, d, e = chain(content, ["A", "B", "C", "D", "E"])
    walk = start(student, a)
    assert not walk.complete and ids(walk.pending) == [b]
    walk = submit(student, walk, b, passed=False)
    assert ids(walk.pending) == [c]
    walk = submit(student, walk, c, passed=False)
    assert ids(walk.pending) == [d]
    walk = submit(student, walk, d, passed=False)
    assert walk.complete and walk.pending == []  # E is a 4th level: never asked
    assert walk.root.concept_id == d
    assert ids(walk.chain) == [a, b, c, d]  # from the failed concept down to the root
    assert ids(walk.checked) == [b, c, d]
    assert walk.depth == 3
    assert "may come from" in walk.message and "D" in walk.message


def test_a_passed_prerequisite_is_not_walked_further(student, content):
    a, b, c = chain(content, ["A", "B", "C"])
    walk = submit(student, start(student, a), b, passed=True)
    assert walk.complete and walk.root is None and walk.chain == []
    assert ids(walk.checked) == [b]
    assert "did not find" in walk.message


def test_deepest_failing_prerequisite_wins_over_a_shallower_one(student, content):
    a, b, c, d = (content.concept(n) for n in "ABCD")
    content.edge(a, b)
    content.edge(a, c)
    content.edge(c, d)
    walk = start(student, a)
    assert set(ids(walk.pending)) == {b, c}
    walk = submit(student, walk, b, passed=False)
    walk = submit(student, walk, c, passed=False)
    walk = submit(student, walk, d, passed=False)
    assert walk.complete and walk.root.concept_id == d and ids(walk.chain) == [a, c, d]


def test_concept_without_prerequisites_completes_at_once_with_no_root(student, content):
    a = content.concept("Alone")
    walk = start(student, a)
    assert walk.complete and walk.root is None and walk.pending == []


def test_unapproved_prerequisite_counts_as_missing(student, content):
    a = content.concept("A")
    draft = content.concept("Draft", status="draft")
    content.edge(a, draft)
    assert start(student, a).complete


def test_a_cycle_ends_the_walk(student, content):
    a, b, c = (content.concept(n) for n in "ABC")
    content.edge(a, b)
    content.edge(b, c)
    content.edge(c, a)  # cycle back to the start
    walk = start(student, a)
    walk = submit(student, walk, b, passed=False)
    walk = submit(student, walk, c, passed=False)
    assert walk.complete and walk.root.concept_id == c and ids(walk.chain) == [a, b, c]


def test_the_walk_resumes_after_a_restart(student, content, new_app_engine):
    a, b, c, d = chain(content, ["A", "B", "C", "D"])
    first = start(student, a)
    first = submit(student, first, b, passed=False)
    # a new server: new engine, new connections, nothing in memory
    resumed = start(student, a, engine=new_app_engine)
    assert resumed.walk_id == first.walk_id
    assert ids(resumed.pending) == [c] and ids(resumed.checked) == [b]
    with student_session(new_app_engine, student.id) as s:
        assert get_walk(s, student.id, a).walk_id == first.walk_id
    done = submit(student, resumed, c, passed=False, engine=new_app_engine)
    done = submit(student, done, d, passed=True, engine=new_app_engine)
    assert done.complete and done.root.concept_id == c


def test_bad_results_are_refused(student, content):
    a, b, c = chain(content, ["A", "B", "C"])
    walk = start(student, a)
    with pytest.raises(ApiError) as err:
        submit(student, walk, c, passed=False)  # C is not waiting for a check yet
    assert err.value.status == 409
    submit(student, walk, b, passed=False)
    with pytest.raises(ApiError) as err:
        submit(student, walk, b, passed=True)  # B already has a result
    assert err.value.status == 409
    bogus = walk.model_copy(update={"walk_id": uuid.uuid4()})
    with pytest.raises(ApiError) as err:
        submit(student, bogus, b, passed=True)
    assert err.value.status == 404


def test_choice_is_stored_only_for_a_finished_walk_with_a_root(student, content, new_app_engine):
    a, b = chain(content, ["A", "B"])
    walk = start(student, a)
    with pytest.raises(ApiError) as err, student.session() as s:
        choose_root_cause_action(s, student.id, a, "fix_root_now")
    assert err.value.code == "walk_not_complete"
    submit(student, walk, b, passed=False)
    with student.session() as s:
        assert choose_root_cause_action(s, student.id, a, "carry_on").choice == "carry_on"
    with student_session(new_app_engine, student.id) as s:
        assert get_walk(s, student.id, a).choice == "carry_on"
        assert choose_root_cause_action(s, student.id, a, "fix_root_now").choice == "fix_root_now"


def test_choice_without_a_root_is_refused(student, content):
    a, b = chain(content, ["A", "B"])
    submit(student, start(student, a), b, passed=True)
    with pytest.raises(ApiError) as err, student.session() as s:
        choose_root_cause_action(s, student.id, a, "fix_root_now")
    assert err.value.code == "no_root_found"


def test_choice_without_a_walk_is_not_found(student, content):
    with pytest.raises(ApiError) as err, student.session() as s:
        choose_root_cause_action(s, student.id, content.concept("A"), "carry_on")
    assert err.value.status == 404


def test_walks_of_two_students_are_separate(student, other_student, content):
    a, b = chain(content, ["A", "B"])
    mine = start(student, a)
    assert get_walk_for(other_student, a) is None
    with pytest.raises(ApiError) as err:
        submit(other_student, mine, b, passed=False)  # my walk id, their session
    assert err.value.status == 404
    theirs = start(other_student, a)
    assert theirs.walk_id != mine.walk_id
    submit(other_student, theirs, b, passed=False)
    assert ids(get_walk_for(student, a).checked) == []  # mine is untouched


def get_walk_for(student, concept):
    with student.session() as s:
        return get_walk(s, student.id, concept)


def test_other_preferences_are_kept(student, content, owner_engine):
    a, b = chain(content, ["A", "B"])
    with owner_engine.begin() as c:
        c.execute(text("UPDATE students SET preferences = '{\"question_frequency\": \"after_section\"}'::jsonb "
                       "WHERE id = :i"), {"i": student.id})
    submit(student, start(student, a), b, passed=False)
    with owner_engine.begin() as c:
        prefs = c.execute(text("SELECT preferences FROM students WHERE id = :i"), {"i": student.id}).scalar()
    assert prefs["question_frequency"] == "after_section" and "root_cause_walks" in prefs


def test_failed_twice_counts_incorrect_attempts_on_the_concept(student, content):
    a = content.concept("A")
    other = content.concept("Other")
    q1, q2 = content.question(a), content.question(a)
    with student.session() as s:
        assert not failed_twice(s, student.id, a)
    content.attempt(student.id, q1, correct=False)
    content.attempt(student.id, content.question(other), correct=False)
    with student.session() as s:
        assert not failed_twice(s, student.id, a)
    content.attempt(student.id, q2, correct=False)
    with student.session() as s:
        assert failed_twice(s, student.id, a)


def test_a_finished_walk_is_redone_after_two_new_failures_but_not_before(student, content):
    """Stale diagnosis: new evidence after a finished walk starts a fresh walk."""
    a = content.concept("Fresh")
    first = start(student, a)
    assert first.complete  # no prerequisites: finishes at once
    assert start(student, a).walk_id == first.walk_id  # no new evidence: same result
    content.attempt(student.id, content.question(a), correct=False)
    assert start(student, a).walk_id == first.walk_id  # one new failure is not enough
    content.attempt(student.id, content.question(a), correct=False)
    fresh = start(student, a)
    assert fresh.walk_id != first.walk_id and fresh.choice is None


def test_an_unfinished_walk_is_resumed_even_after_new_failures(student, content):
    a, _ = chain(content, ["Ua", "Ub"])
    w = start(student, a)
    assert not w.complete
    for _ in range(3):
        content.attempt(student.id, content.question(a), correct=False)
    assert start(student, a).walk_id == w.walk_id
