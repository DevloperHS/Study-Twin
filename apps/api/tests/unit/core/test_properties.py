from datetime import UTC, datetime, timedelta

from hypothesis import given
from hypothesis import strategies as st

from core.beliefs import challenge, record_pass, record_wrong
from core.bkt import bkt_update
from core.concept_state import MIN_REVIEW_GAP, UNDERSTOOD_MASTERY, concept_state
from core.refresher import select_refreshers
from core.root_cause import MAX_DEPTH, find_root_cause
from core.schemas import BKTParams, ConceptState, Confidence, PrerequisiteStatus
from core.scoring import score_msq

T0 = datetime(2026, 1, 1, tzinfo=UTC)
unit = st.floats(min_value=0, max_value=1, allow_nan=False)
confidences = st.sampled_from(list(Confidence))


@st.composite
def bkt_params(draw):
    slip = draw(st.floats(min_value=0, max_value=0.95))
    guess = draw(st.floats(min_value=0, max_value=0.95 - slip))
    return BKTParams(p_init=draw(unit), p_learn=draw(unit), p_slip=slip, p_guess=guess)


@given(bkt_params(), st.lists(st.tuples(st.booleans(), confidences), max_size=60))
def test_mastery_stays_in_unit_interval(params, answers):
    m = params.p_init
    for correct, conf in answers:
        m = bkt_update(m, correct, params, conf)
        assert 0.0 <= m <= 1.0


@given(st.sets(st.integers(0, 4)), st.sets(st.integers(0, 4)))
def test_msq_score_in_unit_interval(selected, key):
    r = score_msq(selected, key)
    assert 0.0 <= r.score <= 1.0
    assert r.passed == (r.score >= 0.6 - 1e-9)


@given(st.sets(st.integers(0, 4)), st.sets(st.integers(0, 4)), st.integers(0, 4))
def test_msq_fixing_a_decision_never_lowers_the_score(selected, key, option):
    before = score_msq(selected, key)
    fixed = set(selected) - {option} if option not in key else set(selected) | {option}
    after = score_msq(fixed, key)
    assert after.score >= before.score
    assert after.passed >= before.passed


belief_steps = st.lists(
    st.tuples(st.sampled_from(["wrong", "confirm", "pass", "challenge"]), st.integers(0, 3)),
    max_size=8,
)


def build_beliefs(steps):
    rec = None
    for kind, q in steps:
        if kind in ("wrong", "confirm"):
            rec = record_wrong(rec, "b", f"q{q}", is_confirmation=kind == "confirm")
        elif rec is not None:
            rec = record_pass(rec) if kind == "pass" else challenge(rec)
    return [rec] if rec else []


@given(
    mastery=unit,
    n=st.integers(0, 10),
    c_offset=st.none() | st.integers(0, 30),
    review_offsets=st.lists(st.integers(0, 60), max_size=3),
    steps=belief_steps,
)
def test_understood_only_when_rule_2_4_holds(mastery, n, c_offset, review_offsets, steps):
    c_at = None if c_offset is None else T0 + timedelta(days=c_offset)
    reviews = [T0 + timedelta(days=d) for d in review_offsets]
    beliefs = build_beliefs(steps)
    state = concept_state(mastery, n, c_at, reviews, beliefs)

    confirmed = any(b.status == "confirmed" for b in beliefs)
    base = n > 0 and mastery >= UNDERSTOOD_MASTERY and c_at is not None and not confirmed
    assert (state in (ConceptState.UNDERSTOOD, ConceptState.SOLID)) == base
    if state == ConceptState.SOLID:
        assert any(r >= c_at + MIN_REVIEW_GAP for r in reviews)
    if n == 0:
        assert state == ConceptState.NOT_SEEN


prereq = st.builds(
    PrerequisiteStatus,
    concept_id=st.text(min_size=1, max_size=3),
    name=st.just("X"),
    state=st.sampled_from(list(ConceptState)),
    due=st.booleans(),
    mastery=unit,
    wrong=st.none() | st.integers(0, 5),
    total=st.none() | st.integers(0, 5),
    days_since_practice=st.none() | st.integers(0, 400),
)


@given(st.lists(prereq, max_size=12), st.integers(-3, 10))
def test_refresher_count_never_exceeds_two(prereqs, max_count):
    out = select_refreshers(prereqs, max_count)
    assert len(out) <= 2
    ids = {p.concept_id for p in prereqs if p.state != ConceptState.NOT_SEEN}
    assert all(r.concept_id in ids and r.reason for r in out)


nodes = st.integers(0, 7).map(lambda i: f"n{i}")
graphs = st.dictionaries(nodes, st.lists(nodes, max_size=4), max_size=8)
results = st.dictionaries(nodes, st.booleans(), max_size=8)


@given(nodes, graphs, results)
def test_root_walk_is_bounded_and_terminates_on_any_graph(start, graph, failed):
    r = find_root_cause(start, graph, failed)
    assert 0 <= r.depth <= MAX_DEPTH
    assert len(r.chain) <= MAX_DEPTH + 1
    if r.root is None:
        assert r.chain == ()
    else:
        assert r.chain[0] == start and r.chain[-1] == r.root
        assert failed[r.root] is True
        assert len(r.chain) == r.depth + 1
    assert start not in r.checked and start not in r.pending
    assert len(set(r.checked + r.pending)) == len(r.checked) + len(r.pending)
