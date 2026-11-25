"""Pure rules of the misconception component: confidence and wording."""

import re

import pytest

from core.schemas import BeliefStatus
from misconception.rules import belief_confidence, humanize_key, weak_concept_confidence, wording

FACT = re.compile(r"\byou (have|hold|believe|think|are wrong)\b|\bmisconception\b", re.I)


def test_confidence_is_zero_without_evidence():
    assert belief_confidence([]) == 0.0


def test_certain_wrong_answer_is_stronger_than_a_guess():
    assert belief_confidence([("certain", False)]) > belief_confidence([("guessing", False)])


def test_confirmation_question_adds_weight_and_more_evidence_adds_confidence():
    one = belief_confidence([("fairly_sure", False)])
    assert belief_confidence([("fairly_sure", True)]) > one
    assert belief_confidence([("fairly_sure", False), ("fairly_sure", False)]) > one


def test_confidence_stays_below_one_for_any_amount_of_evidence():
    assert belief_confidence([("certain", True)] * 50) < 1.0


def test_weak_concept_confidence_grows_with_evidence_and_low_mastery():
    assert weak_concept_confidence(5, 0.1) > weak_concept_confidence(1, 0.1)
    assert weak_concept_confidence(3, 0.1) > weak_concept_confidence(3, 0.6)
    assert 0 <= weak_concept_confidence(99, 0.0) <= 1


def test_humanize_key():
    assert humanize_key("chain-rule_dropped") == "chain rule dropped"


@pytest.mark.parametrize("status", list(BeliefStatus))
@pytest.mark.parametrize("n", [1, 2, 5])
def test_wording_never_states_a_belief_as_fact(status, n):
    text = wording(status, "the derivative of a product is the product of derivatives", n)
    assert not FACT.search(text)
    assert re.search(r"\bmay\b|hypothesis|disagree", text)


def test_wording_mentions_the_evidence_count():
    assert "2 separate" in wording(BeliefStatus.CONFIRMED, "x", 2)
    assert "evidence" in wording(BeliefStatus.HYPOTHESIS, "x", 1)
