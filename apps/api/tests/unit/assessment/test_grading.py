from itertools import combinations

import pytest
from hypothesis import given
from hypothesis import strategies as st

from assessment.grading import SelectionError, band_for, grade

MCQ = list("abcd")
MSQ = list("abcde")
ALL_SUBSETS = [list(c) for r in range(6) for c in combinations(MSQ, r)]
KEYS = [["a"], ["a", "b", "c"], ["b", "d"], ["a", "b", "c", "d", "e"], ["e"], ["c", "d"]]


def test_there_are_32_msq_combinations():
    assert len(ALL_SUBSETS) == 32


@pytest.mark.parametrize("key", KEYS)
def test_msq_exact_over_all_32_combinations(key):
    for chosen in ALL_SUBSETS:
        # oracle: every option is one decision, right +1, wrong -1
        decisions = [(o in chosen) == (o in key) for o in MSQ]
        net = sum(1 if d else -1 for d in decisions)
        expected_score = max(0, net) / 5
        result = grade("msq", MSQ, key, chosen)
        assert result.score == pytest.approx(expected_score)
        assert result.passed == (expected_score >= 0.6 - 1e-9)


def test_pass_threshold_is_exactly_point_six():
    key = ["a", "b", "c"]
    assert grade("msq", MSQ, key, ["a", "b", "c"]).score == 1.0
    one_slip = grade("msq", MSQ, key, ["a", "b", "c", "d"])
    assert one_slip.score == pytest.approx(0.6) and one_slip.passed
    two_slips = grade("msq", MSQ, key, ["a", "b", "c", "d", "e"])
    assert two_slips.score == pytest.approx(0.2) and not two_slips.passed
    just_below = grade("msq", MSQ, key, ["a", "b", "d"])
    assert just_below.score == pytest.approx(0.2) and not just_below.passed


def test_msq_empty_selection_is_a_valid_answer_that_scores_by_its_decisions():
    assert grade("msq", MSQ, ["a", "b", "c"], []).score == pytest.approx(0.0)
    assert grade("msq", MSQ, ["a"], []).score == pytest.approx(0.6)  # four of five decisions right


def test_mcq_one_decision():
    for right in MCQ:
        for chosen in MCQ:
            result = grade("mcq", MCQ, [right], [chosen])
            assert result.passed == (chosen == right)
            assert result.score == (1.0 if chosen == right else 0.0)


def test_mcq_needs_exactly_one_option():
    for bad in ([], ["a", "b"]):
        with pytest.raises(SelectionError):
            grade("mcq", MCQ, ["a"], bad)


def test_unknown_or_repeated_option_ids_are_refused_without_naming_the_key():
    for bad in (["z"], ["a", "a"], ["A"]):
        with pytest.raises(SelectionError) as info:
            grade("msq", MSQ, ["a", "b"], bad)
        assert "correct" not in str(info.value).lower() and "key" not in str(info.value).lower()


def test_bands_are_coarse():
    assert band_for(grade("msq", MSQ, ["a", "b", "c"], ["a", "b", "c"])) == "passed"
    assert band_for(grade("msq", MSQ, ["a", "b", "c"], ["a", "b", "c", "d"])) == "passed"
    assert band_for(grade("msq", MSQ, ["a", "b", "c"], ["a", "b", "c", "d", "e"])) == "almost"
    assert band_for(grade("msq", MSQ, ["a", "b", "c"], ["d", "e"])) == "not_yet"
    assert band_for(grade("mcq", MCQ, ["a"], ["b"])) == "not_yet"


@given(key=st.lists(st.sampled_from(MSQ), min_size=1, unique=True),
       chosen=st.lists(st.sampled_from(MSQ), unique=True))
def test_msq_score_stays_in_unit_interval_and_band_hides_the_count(key, chosen):
    result = grade("msq", MSQ, key, chosen)
    assert 0.0 <= result.score <= 1.0
    assert set(result.model_dump()) == {"score", "passed"}
    assert band_for(result) in {"passed", "almost", "not_yet"}
    assert (band_for(result) == "passed") == result.passed
