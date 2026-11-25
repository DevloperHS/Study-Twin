"""PRD 4.10 loop story: fail the Chain Rule in Differentiation, move on, open
Application of Derivatives, get the refresher with the right reason."""

from datetime import UTC, datetime, timedelta

from core.beliefs import record_wrong
from core.bkt import bkt_update, initial_mastery
from core.concept_state import concept_state
from core.forgetting import initial_memory, is_due, recall_probability, review
from core.refresher import select_refreshers
from core.root_cause import find_root_cause
from core.schemas import DEFAULT_BKT, ConceptState, Confidence, PrerequisiteStatus
from core.scoring import score_mcq, score_msq

T0 = datetime(2026, 3, 2, 10, 0, tzinfo=UTC)


def test_fail_chain_rule_move_on_then_get_refresher():
    # Differentiation: the student answers four chain-rule questions, three wrong.
    answers = [
        ("q1", score_mcq(0, 2).passed, Confidence.CERTAIN),  # wrong, certain
        ("q2", score_msq({0, 1}, {2, 3, 4}).passed, Confidence.FAIRLY_SURE),  # wrong
        ("q3", score_msq({2, 3, 4}, {2, 3, 4}).passed, Confidence.FAIRLY_SURE),  # right
        ("q4", score_msq({0}, {1, 2}).passed, Confidence.GUESSING),  # wrong
    ]
    assert [a[1] for a in answers] == [False, False, True, False]

    mastery, memory, belief = initial_mastery(), None, None
    for i, (qid, passed, conf) in enumerate(answers):
        when = T0 + timedelta(minutes=i)
        mastery = bkt_update(mastery, passed, DEFAULT_BKT, conf)
        memory = review(memory, when, passed, 0.6, conf) if memory else initial_memory(when, 0.6)
        if not passed:  # all wrong options point to the same named belief
            belief = record_wrong(belief, "differentiate-outer-only", qid)

    wrong, total = 3, 4
    state = concept_state(mastery, total, None, [], [belief])
    assert state == ConceptState.SHAKY
    assert mastery < 0.8

    # Three days later the student opens Application of Derivatives.
    now = T0 + timedelta(days=3)
    due = is_due(recall_probability(memory, now))  # may or may not be due; Shaky is enough

    prereqs = [
        PrerequisiteStatus(
            concept_id="chain-rule", name="Chain Rule", state=state, due=due, mastery=mastery,
            source_chapter="Differentiation", wrong=wrong, total=total, days_since_practice=3,
        ),
        PrerequisiteStatus(
            concept_id="limits", name="Limits", state=ConceptState.SOLID, due=False,
            mastery=0.95, source_chapter="Limits",
        ),
    ]
    refreshers = select_refreshers(prereqs)
    assert [r.concept_id for r in refreshers] == ["chain-rule"]
    assert refreshers[0].reason == (
        "Chain Rule was shaky in Differentiation (3 wrong of 4). You need it here."
    )


def test_failing_application_twice_points_back_to_chain_rule():
    graph = {"app-derivatives": ["chain-rule", "limits"], "chain-rule": ["composite-functions"]}
    first = find_root_cause("app-derivatives", graph, {})
    assert first.pending == ("chain-rule", "limits")
    second = find_root_cause("app-derivatives", graph, {"chain-rule": True, "limits": False})
    assert second.root == "chain-rule"
    assert second.pending == ("composite-functions",)
    final = find_root_cause(
        "app-derivatives", graph, {"chain-rule": True, "limits": False, "composite-functions": False}
    )
    assert final.root == "chain-rule" and final.complete
    assert final.chain == ("app-derivatives", "chain-rule")
