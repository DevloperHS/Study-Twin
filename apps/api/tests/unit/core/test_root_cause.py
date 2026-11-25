from core.root_cause import MAX_DEPTH, find_root_cause

GRAPH = {
    "app-derivatives": ["chain-rule", "limits"],
    "chain-rule": ["composite-functions", "power-rule"],
    "composite-functions": ["functions"],
    "functions": ["sets"],
    "sets": ["logic"],
    "power-rule": [],
    "limits": [],
}


def test_nothing_tested_asks_for_direct_prerequisites():
    r = find_root_cause("app-derivatives", GRAPH, {})
    assert r.root is None
    assert r.pending == ("chain-rule", "limits")
    assert r.checked == ()


def test_all_prerequisites_pass_means_no_prerequisite_root():
    r = find_root_cause("app-derivatives", GRAPH, {"chain-rule": False, "limits": False})
    assert r.root is None and r.pending == () and r.complete


def test_single_failing_prerequisite_is_the_root_but_deeper_ones_are_pending():
    r = find_root_cause("app-derivatives", GRAPH, {"chain-rule": True, "limits": False})
    assert r.root == "chain-rule"
    assert r.pending == ("composite-functions", "power-rule")
    assert not r.complete


def test_deepest_failing_prerequisite_wins():
    failed = {
        "chain-rule": True, "limits": False, "composite-functions": True,
        "power-rule": False, "functions": True,
    }
    r = find_root_cause("app-derivatives", GRAPH, failed)
    assert r.root == "functions"
    assert r.chain == ("app-derivatives", "chain-rule", "composite-functions", "functions")
    assert r.depth == 3
    assert set(r.checked) == set(failed)


def test_walk_stops_at_three_levels():
    failed = {"chain-rule": True, "composite-functions": True, "functions": True, "sets": True}
    r = find_root_cause("app-derivatives", GRAPH, failed)
    assert r.root == "functions"  # "sets" is level 4 and is never looked at
    assert "sets" not in r.checked and "sets" not in r.pending
    assert MAX_DEPTH == 3


def test_ties_go_to_the_first_found():
    failed = {"chain-rule": True, "limits": True}
    assert find_root_cause("app-derivatives", GRAPH, failed).root == "chain-rule"


def test_passed_prerequisite_is_not_walked_further():
    r = find_root_cause("app-derivatives", GRAPH, {"chain-rule": False, "limits": False})
    assert "composite-functions" not in r.pending


def test_cycle_terminates():
    cyc = {"a": ["b"], "b": ["c"], "c": ["a"]}
    r = find_root_cause("a", cyc, {"b": True, "c": True})
    assert r.root == "c" and r.depth == 2


def test_self_loop_terminates():
    assert find_root_cause("a", {"a": ["a"]}, {}).pending == ()


def test_missing_nodes_and_empty_graph():
    r = find_root_cause("ghost", {}, {})
    assert r.root is None and r.complete
    r = find_root_cause("a", {"a": ["missing"]}, {"missing": True})
    assert r.root == "missing"


def test_diamond_visits_each_node_once():
    g = {"a": ["b", "c"], "b": ["d"], "c": ["d"]}
    r = find_root_cause("a", g, {"b": True, "c": True})
    assert r.pending == ("d",)
