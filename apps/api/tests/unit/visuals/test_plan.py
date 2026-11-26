"""plan() is a pure function of plain data: no database, no AI."""

import re

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from visuals.plan import BeliefFact, plan

STATES = ["not_seen", "shaky", "understood", "solid"]
START = {"h": 1.5}


def make(state="understood", total=4, wrong=1, beliefs=(), starts=None):
    return plan(state, total, wrong, beliefs, starts or {})


def test_not_seen_gets_small_steps_slow_pace_and_steps_on():
    p = make("not_seen", total=0, wrong=0)
    assert (p.variant, p.pace, p.steps_on) == ("small_steps", "slow", True)
    assert p.start is None and "not practised" in p.reason


def test_shaky_gets_small_steps_and_the_evidence_in_the_reason():
    p = make("shaky", total=4, wrong=3)
    assert (p.variant, p.pace, p.steps_on) == ("small_steps", "slow", True)
    assert "3 wrong of 4" in p.reason


def test_understood_is_the_standard_variant():
    p = make("understood")
    assert (p.variant, p.pace, p.steps_on) == ("standard", "normal", False)


def test_solid_gets_the_short_variant():
    p = make("solid", total=9, wrong=0)
    assert (p.variant, p.pace, p.steps_on) == ("short", "fast", False) and "0 wrong of 9" in p.reason


@pytest.mark.parametrize("status", ["confirmed", "hypothesis"])
def test_an_active_wrong_belief_picks_the_start_that_exposes_it(status):
    p = make("shaky", beliefs=[BeliefFact("slope-is-average", status)], starts={"slope-is-average": START})
    assert p.start == START and "may" in p.reason


def test_resolved_or_challenged_beliefs_do_not_steer_the_start():
    for status in ("resolved", "challenged"):
        p = make("shaky", beliefs=[BeliefFact("slope-is-average", status)], starts={"slope-is-average": START})
        assert p.start is None


def test_a_belief_without_a_start_case_changes_nothing():
    assert make("shaky", beliefs=[BeliefFact("unknown", "confirmed")], starts={"other": START}).start is None


def test_confirmed_beats_hypothesis_and_ties_are_broken_by_key():
    beliefs = [BeliefFact("b-hyp", "hypothesis"), BeliefFact("z-conf", "confirmed"), BeliefFact("a-conf", "confirmed")]
    starts = {"b-hyp": {"h": 1}, "z-conf": {"h": 2}, "a-conf": {"h": 0.5}}
    assert make("shaky", beliefs=beliefs, starts=starts).start == {"h": 0.5}


def test_the_returned_start_is_a_copy():
    starts = {"b": {"h": 1.5}}
    p = make("shaky", beliefs=[BeliefFact("b", "confirmed")], starts=starts)
    p.start["h"] = 99
    assert starts["b"]["h"] == 1.5


@pytest.mark.parametrize("args", [("weird", 1, 0), ("shaky", -1, 0), ("shaky", 2, 3)])
def test_bad_input_is_refused(args):
    with pytest.raises(ValueError):
        plan(*args, [], {})


beliefs_st = st.lists(st.builds(BeliefFact, st.text("abcdef-", min_size=1, max_size=8).map(lambda s: "bk~" + s),
                                st.sampled_from(["hypothesis", "confirmed", "resolved", "challenged"])), max_size=4)
totals = st.integers(0, 50).flatmap(lambda t: st.tuples(st.just(t), st.integers(0, t)))


@settings(max_examples=300)
@given(st.sampled_from(["not_seen", "shaky"]), totals, beliefs_st)
def test_a_not_seen_or_shaky_concept_always_gets_steps_on_and_a_slow_pace(state, tw, beliefs):
    total, wrong = tw
    starts = {b.key: START for b in beliefs}
    p = plan(state, total, wrong, beliefs, starts)
    assert p.steps_on is True and p.pace == "slow" and p.variant == "small_steps"


@settings(max_examples=300)
@given(st.sampled_from(STATES), totals, beliefs_st)
def test_the_reason_never_states_a_belief_as_a_fact(state, tw, beliefs):
    total, wrong = tw
    p = plan(state, total, wrong, beliefs, {b.key: START for b in beliefs})
    assert p.reason.endswith(".") and len(p.reason) < 200
    assert not re.search(r"\byou (believe|think|misunderstand|always|are wrong|have a misconception)\b|"
                         r"\bmisconception\b|\bbelief\b", p.reason, re.IGNORECASE)
    for b in beliefs:
        assert b.key not in p.reason  # a belief key is never echoed
    if p.start is not None:
        assert "may" in p.reason  # a start from a belief is presented as a possibility


@settings(max_examples=200)
@given(st.sampled_from(STATES), totals, beliefs_st)
def test_plan_is_deterministic(state, tw, beliefs):
    total, wrong = tw
    starts = {b.key: START for b in beliefs}
    assert plan(state, total, wrong, beliefs, starts) == plan(state, total, wrong, beliefs, starts)
