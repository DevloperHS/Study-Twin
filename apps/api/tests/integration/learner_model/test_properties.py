"""PRD 4.10 property tests, run against the real database: random answer sequences, any order,
with repeats and late arrivals."""

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import text

from core.concept_state import MIN_REVIEW_GAP
from core.schemas import ConceptState
from learner_model.read import learner_map
from learner_model.service import rebuild_mastery_from_events, record_attempt

step = st.tuples(
    st.sampled_from("ABC"), st.booleans(), st.sampled_from(["guessing", "fairly_sure", "certain"]),
    st.sampled_from(["diagnostic", "topic_test", "review"]), st.floats(0, 12, allow_nan=False),
    st.booleans(),  # send it a second time
)
SETTINGS = settings(max_examples=40, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture])


def _passes_the_rule(world, student_id, concept_id) -> dict:
    """Independent facts read straight from the stored attempts, for checking Solid by hand."""
    with world.owner.begin() as conn:
        rows = conn.execute(text(
            "SELECT created_at, is_correct, response->'_lm'->>'purpose' FROM attempts "
            "WHERE student_id = :s AND response->'_lm'->>'concept_id' = :c ORDER BY created_at, id"),
            {"s": student_id, "c": str(concept_id)}).all()
    c_start = None
    for at, ok, purpose in rows:
        if purpose == "C":
            c_start = (c_start or at) if ok else None
    later_pass = c_start is not None and any(ok and at >= c_start + MIN_REVIEW_GAP for at, ok, _ in rows)
    return {"c_start": c_start, "later_pass": later_pass}


@SETTINGS
@given(st.lists(step, min_size=1, max_size=25))
def test_mastery_stays_in_range_and_states_obey_the_rule(world, steps):
    s, kit = world.student(), world.concept()
    for purpose, ok, confidence, context, day, repeat in steps:
        a = s.attempt(kit, purpose, ok, day, confidence=confidence, context=context)
        with s.session() as db:
            status = record_attempt(db, s.id, a)
            if repeat:
                assert record_attempt(db, s.id, a) == status  # idempotent

        assert status.mastery is not None and 0.0 <= status.mastery <= 1.0
        if status.state in (ConceptState.UNDERSTOOD, ConceptState.SOLID):
            facts = _passes_the_rule(world, s.id, kit.concept_id)
            assert status.mastery >= 0.8 and facts["c_start"] is not None
            assert (status.state == ConceptState.SOLID) == facts["later_pass"]
        else:
            assert status.state == ConceptState.SHAKY  # evidence exists, so never Not seen here

    with s.session() as db:
        (final,) = [c for c in learner_map(db, s.id, kit.chapter) if c.concept_id == kit.concept_id]
    assert final.evidence_count == world.attempt_count(s.id) == len(steps)  # repeats added nothing


@SETTINGS
@given(st.lists(step, min_size=1, max_size=20))
def test_rebuild_equals_incremental_for_any_history(world, steps):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        for purpose, ok, confidence, context, day, _ in steps:
            record_attempt(db, s.id, s.attempt(kit, purpose, ok, day, confidence=confidence, context=context))
    before = world.mastery_rows(s.id)
    with s.session() as db:
        rebuild_mastery_from_events(db, s.id)
    assert world.mastery_rows(s.id) == before


@SETTINGS
@given(st.lists(step, min_size=1, max_size=10), st.lists(step, min_size=1, max_size=10))
def test_one_students_evidence_never_moves_anothers(world, mine, theirs):
    a, b, kit = world.student(), world.student(), world.concept()
    with b.session() as db:
        for purpose, ok, confidence, context, day, _ in theirs:
            record_attempt(db, b.id, b.attempt(kit, purpose, ok, day, confidence=confidence, context=context))
    snapshot = world.mastery_rows(b.id)
    with a.session() as db:
        for purpose, ok, confidence, context, day, _ in mine:
            record_attempt(db, a.id, a.attempt(kit, purpose, ok, day, confidence=confidence, context=context))
        rebuild_mastery_from_events(db, a.id)
    assert world.mastery_rows(b.id) == snapshot
    assert world.attempt_count(a.id) == len(mine)
