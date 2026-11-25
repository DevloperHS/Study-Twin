"""Property test: the walk over random prerequisite graphs written to the real database.

An independent breadth-first oracle (written here, not taken from core) says which concepts the
walk may reach and which failing one is deepest.
"""

from collections import deque

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from db.session import student_session
from misconception.walk import start_root_cause_walk, submit_walk_result

MAX_NODES = 8


@st.composite
def graphs(draw, acyclic: bool):
    n = draw(st.integers(1, MAX_NODES))
    pairs = [(a, b) for a in range(n) for b in range(n) if a != b and (not acyclic or a < b)]
    edges = draw(st.lists(st.sampled_from(pairs), unique=True, max_size=14)) if pairs else []
    failing = draw(st.sets(st.integers(0, n - 1)))
    return n, edges, failing


def oracle(edges, failing):
    """Distances from node 0 where only failed concepts are expanded, at most 3 levels."""
    prereqs: dict[int, list[int]] = {}
    for a, b in edges:
        prereqs.setdefault(a, []).append(b)
    dist = {0: 0}
    queue = deque([0])
    while queue:
        node = queue.popleft()
        if dist[node] == 3 or (node != 0 and node not in failing):
            continue
        for p in prereqs.get(node, []):
            if p not in dist:
                dist[p] = dist[node] + 1
                queue.append(p)
    return dist


def run_walk(student, ids, failing, engine):
    """Answer every pending check from `failing`, restarting the 'server' between steps."""
    with student_session(engine, student.id) as s:
        walk = start_root_cause_walk(s, student.id, ids[0])
    asked = []
    for _ in range(len(ids) + 1):
        if walk.complete:
            return walk, asked
        with student_session(engine, student.id) as s:  # resumed from the database each time
            again = start_root_cause_walk(s, student.id, ids[0])
        assert (again.walk_id, again.pending, again.checked) == (walk.walk_id, walk.pending, walk.checked)
        target = walk.pending[0].concept_id
        asked.append(target)
        with student_session(engine, student.id) as s:
            walk = submit_walk_result(s, student.id, walk.walk_id, target, passed=ids.index(target) not in failing)
    raise AssertionError("the walk did not end")


@settings(max_examples=40, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(data=st.one_of(graphs(acyclic=True), graphs(acyclic=False)))
def test_walk_over_random_graphs(data, content, make_student, app_engine):
    n, edges, failing = data
    ids = [content.concept(f"N{i}") for i in range(n)]
    for a, b in edges:
        content.edge(ids[a], ids[b])
    student = make_student(consent=False)

    walk, asked = run_walk(student, ids, failing, app_engine)

    dist = oracle(edges, failing)
    reached = {ids[i] for i in dist if i != 0}
    assert len(asked) == len(set(asked))  # nothing is asked twice
    assert set(asked) == {c.concept_id for c in walk.checked}
    assert set(asked) <= reached  # never outside 3 levels, never below a passed concept
    assert walk.depth <= 3 and len(walk.chain) <= 4

    failed_reached = {i: d for i, d in dist.items() if i != 0 and i in failing}
    if not failed_reached:
        assert walk.root is None and walk.chain == []
        return
    deepest = max(failed_reached.values())
    root = ids.index(walk.root.concept_id)
    assert root in failing and failed_reached[root] == deepest == walk.depth  # the DEEPEST failing prerequisite
    chain = [ids.index(c.concept_id) for c in walk.chain]
    assert chain[0] == 0 and chain[-1] == root and len(chain) == deepest + 1
    assert all((a, b) in edges for a, b in zip(chain, chain[1:]))
    assert all(c in failing for c in chain[1:])
