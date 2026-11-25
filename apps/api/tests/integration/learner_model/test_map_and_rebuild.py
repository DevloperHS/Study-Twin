"""The read model and the rebuild, against the real database."""

import uuid

from sqlalchemy import text

from core.schemas import ConceptState
from learner_model.read import concept_detail, concept_status, learner_map
from learner_model.service import apply_topic_test, rebuild_mastery_from_events, record_attempt
from tests.integration.learner_model.conftest import BASE


def _chapter() -> str:
    return f"chapter-{uuid.uuid4().hex[:8]}"


# --- read model -------------------------------------------------------------------------------


def test_the_map_lists_every_concept_of_the_chapter_including_unseen_ones(world):
    s, chapter = world.student(), _chapter()
    seen, unseen = world.concept("Seen", chapter), world.concept("Unseen", chapter)
    elsewhere = world.concept("Elsewhere", _chapter())
    with s.session() as db:
        record_attempt(db, s.id, s.attempt(seen, "A", True))
        in_chapter = {c.concept_id: c for c in learner_map(db, s.id, chapter)}
        everything = {c.concept_id for c in learner_map(db, s.id)}

    assert set(in_chapter) == {seen.concept_id, unseen.concept_id}
    assert {seen.concept_id, unseen.concept_id, elsewhere.concept_id} <= everything
    nothing = in_chapter[unseen.concept_id]
    assert (nothing.state, nothing.mastery, nothing.evidence_count) == (ConceptState.NOT_SEEN, None, 0)
    assert nothing.provisional is False and nothing.last_practised_at is None
    assert nothing.evidence_note == "No answers yet, so there is no estimate."
    one = in_chapter[seen.concept_id]
    assert one.evidence_count == 1 and one.provisional and one.last_practised_at == BASE
    assert (one.name, one.chapter, one.subject, one.slug) == ("Seen", chapter, "maths", f"c-{seen.concept_id}")


def test_drafts_never_appear_on_the_map(world):
    s, chapter = world.student(), _chapter()
    world.concept("Draft", chapter, status="draft")
    with s.session() as db:
        assert learner_map(db, s.id, chapter) == []
        assert concept_status(db, s.id, uuid.uuid4()) is None


def test_a_failed_finished_topic_is_carried_forward_and_an_unfinished_one_is_not(world):
    s, chapter = world.student(), _chapter()
    failed, half_done, passed = (world.concept(n, chapter) for n in ("Failed", "Half", "Passed"))
    with s.session() as db:
        apply_topic_test(db, s.id, failed.concept_id, [
            s.attempt(failed, "A", False), s.attempt(failed, "B", False), s.attempt(failed, "C", True)])
        record_attempt(db, s.id, s.attempt(half_done, "A", False))
        record_attempt(db, s.id, s.attempt(half_done, "B", False))
        for day in range(4):
            record_attempt(db, s.id, s.attempt(passed, "A", True, day, confidence="certain", context="review"))
        apply_topic_test(db, s.id, passed.concept_id, [
            s.attempt(passed, "A", True, 4), s.attempt(passed, "B", True, 4), s.attempt(passed, "C", True, 4)])
        by_name = {c.name: c for c in learner_map(db, s.id, chapter)}

    assert by_name["Failed"].carried_forward is True
    assert by_name["Half"].carried_forward is False
    assert by_name["Passed"].carried_forward is False and by_name["Passed"].state == ConceptState.UNDERSTOOD


def test_the_map_gives_evidence_and_confidence_and_never_a_verdict(world):
    s, chapter = world.student(), _chapter()
    kit = world.concept("Chain Rule", chapter)
    with s.session() as db:
        apply_topic_test(db, s.id, kit.concept_id, [
            s.attempt(kit, "A", False), s.attempt(kit, "B", False), s.attempt(kit, "C", False)])
        (row,) = learner_map(db, s.id, chapter)
    assert row.evidence_count == 3 and row.wrong_count == 3
    assert row.estimate_confidence == "medium"
    assert row.evidence_note == "Based on 3 answers, all wrong."
    assert "weak" not in row.evidence_note.lower() and "do not understand" not in row.evidence_note.lower()


def test_detail_shows_beliefs_as_hypotheses_with_status_and_evidence(world):
    s, kit = world.student(), world.concept()
    with s.session() as db:
        record_attempt(db, s.id, s.attempt(kit, "C", False))
    world.add_belief(s.id, kit, "hypothesis")
    with s.session() as db:
        detail = concept_detail(db, s.id, kit.concept_id)
    (belief,) = detail.beliefs
    assert (belief.belief_key, belief.status, belief.hypothesis) == (
        "multiply-inner", "hypothesis", "May skip the inner derivative")
    assert detail.evidence_count == 1


# --- rebuild ----------------------------------------------------------------------------------


def _play(world, s, kits):
    """A mixed history over two concepts, one answer arriving late (out of order)."""
    steps = [(0, "A", True, 0), (0, "B", False, 0), (1, "A", True, 1), (0, "C", True, 3),
             (1, "B", False, 2), (0, "A", True, 6), (1, "C", True, 1.5), (0, "B", True, 2)]
    with s.session() as db:
        for k, purpose, ok, day in steps:
            record_attempt(db, s.id, s.attempt(kits[k], purpose, ok, day, confidence="certain" if ok else "guessing"))


def test_rebuild_equals_incremental(world):
    s, kits = world.student(), [world.concept(), world.concept()]
    _play(world, s, kits)
    incremental = world.mastery_rows(s.id)
    assert len(incremental) == 2

    with s.session() as db:
        assert rebuild_mastery_from_events(db, s.id) == 2
    assert world.mastery_rows(s.id) == incremental


def test_rebuild_restores_a_damaged_table_from_the_attempts_alone(world):
    s, kits = world.student(), [world.concept(), world.concept()]
    _play(world, s, kits)
    truth = world.mastery_rows(s.id)
    bogus = world.concept()
    with world.owner.begin() as conn:
        conn.execute(text("UPDATE mastery_states SET mastery = 0.05, evidence_count = 99, state = 'shaky' "
                          "WHERE student_id = :s AND concept_id = :c"), {"s": s.id, "c": kits[0].concept_id})
        conn.execute(text("DELETE FROM mastery_states WHERE student_id = :s AND concept_id = :c"),
                     {"s": s.id, "c": kits[1].concept_id})
        conn.execute(text("INSERT INTO mastery_states (student_id, concept_id, mastery, evidence_count, state) "
                          "VALUES (:s, :c, 0.5, 2, 'shaky')"), {"s": s.id, "c": bogus.concept_id})
    assert world.mastery_rows(s.id) != truth

    with s.session() as db:
        rebuild_mastery_from_events(db, s.id)
    assert world.mastery_rows(s.id) == truth


def test_an_answer_arriving_late_gives_the_same_result_as_one_in_order(world):
    in_order, late, kit_a, kit_b = world.student(), world.student(), world.concept(), world.concept()
    days = [(0, "A", True), (1, "B", False), (2, "C", True), (3, "A", False)]
    with in_order.session() as db:
        for day, purpose, ok in days:
            record_attempt(db, in_order.id, in_order.attempt(kit_a, purpose, ok, day))
    with late.session() as db:
        for day, purpose, ok in [days[0], days[2], days[3], days[1]]:
            record_attempt(db, late.id, late.attempt(kit_b, purpose, ok, day))
    assert world.mastery_rows(in_order.id)[kit_a.concept_id] == world.mastery_rows(late.id)[kit_b.concept_id]


def test_rebuilding_one_student_leaves_the_other_alone(world):
    a, b, kit = world.student(), world.student(), world.concept()
    with a.session() as db:
        record_attempt(db, a.id, a.attempt(kit, "A", True))
    with b.session() as db:
        record_attempt(db, b.id, b.attempt(kit, "A", False))
    before_b = world.mastery_rows(b.id)
    with world.owner.begin() as conn:
        conn.execute(text("DELETE FROM mastery_states WHERE student_id = :s"), {"s": a.id})
    with a.session() as db:
        assert rebuild_mastery_from_events(db, a.id) == 1
    assert len(world.mastery_rows(a.id)) == 1
    assert world.mastery_rows(b.id) == before_b


def test_rebuild_with_no_attempts_is_empty(world):
    s = world.student()
    with s.session() as db:
        assert rebuild_mastery_from_events(db, s.id) == 0
