import pytest

from search.fusion import RRF_K, fuse


def test_one_list_keeps_its_order():
    assert [k for k, _ in fuse([["a", "b", "c"]])] == ["a", "b", "c"]


def test_score_is_the_sum_of_one_over_k_plus_rank():
    scores = dict(fuse([["a", "b"], ["b", "c"]]))
    assert scores["a"] == pytest.approx(1 / (RRF_K + 1))
    assert scores["b"] == pytest.approx(1 / (RRF_K + 2) + 1 / (RRF_K + 1))
    assert scores["c"] == pytest.approx(1 / (RRF_K + 2))


def test_an_item_found_by_both_lists_beats_the_top_of_a_single_list():
    ranked = [k for k, _ in fuse([["only-keywords", "both"], ["both", "only-meaning"]])]
    assert ranked[0] == "both"


def test_ties_keep_first_seen_order():
    assert [k for k, _ in fuse([["a"], ["b"]])] == ["a", "b"]


def test_no_lists_no_results():
    assert fuse([]) == []
    assert fuse([[], []]) == []
