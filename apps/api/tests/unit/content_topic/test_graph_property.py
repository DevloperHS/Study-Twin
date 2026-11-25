"""Property: any random DAG of concepts validates; adding an edge that closes a loop is rejected."""

from pathlib import Path

from hypothesis import given, settings
from hypothesis import strategies as st

from content_topic.loader import ChapterBundle
from content_topic.models import AnswerKeys, Chapter, Lessons, Questions
from content_topic.validate import find_cycle_members, validate_bundles
from tests.unit.content_topic.builders import chapter_files


@st.composite
def dags(draw):
    """Concepts c0..cN where each may depend only on lower-numbered ones: acyclic by construction."""
    n = draw(st.integers(min_value=1, max_value=8))
    graph = {}
    for i in range(n):
        lower = [f"c{j}" for j in range(i)]
        graph[f"c{i}"] = draw(st.lists(st.sampled_from(lower), unique=True)) if lower else []
    return graph


def bundle_of(graph: dict[str, list[str]]) -> ChapterBundle:
    f = chapter_files("maths", "prop", graph)
    return ChapterBundle(Path("maths/prop"), Chapter(**f["chapter"]), Lessons(**f["lessons"]), Questions(**f["questions"]),
                         AnswerKeys(**f["answer_keys"]))


def issues(graph):
    return validate_bundles([bundle_of(graph)])


@settings(max_examples=60, deadline=None)
@given(dags())
def test_any_dag_is_accepted(graph):
    assert issues(graph) == []


@settings(max_examples=60, deadline=None)
@given(dags(), st.data())
def test_closing_a_loop_is_rejected(graph, data):
    # pick a node and one of its (transitive) prerequisites, then make the prerequisite depend on the node
    node = data.draw(st.sampled_from(sorted(graph)))
    reachable, stack = set(), [node]
    while stack:
        for p in graph[stack.pop()]:
            if p not in reachable:
                reachable.add(p)
                stack.append(p)
    reachable.add(node)  # a self edge is also a loop
    target = data.draw(st.sampled_from(sorted(reachable)))
    graph = {k: list(v) for k, v in graph.items()}
    graph[target] = [*graph[target], node]
    found = [i for i in issues(graph) if i.code == "prerequisite_cycle"]
    assert len(found) == 1


@given(dags())
def test_cycle_finder_is_empty_on_a_dag(graph):
    assert find_cycle_members(graph) == set()
