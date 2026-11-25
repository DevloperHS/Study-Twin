"""Decision logic on REAL checker replies recorded from gemini-4-hydrogen in the first real run."""

import json
from pathlib import Path

import pytest
from content_build.blind import compare, next_step
from content_build.drafts import BlindAnswers, QuestionDraft

DATA = json.loads((Path(__file__).parent / "recorded" / "real_blind_replies.json").read_text(encoding="utf-8"))
QUESTIONS = [QuestionDraft.model_validate(q) for q in DATA["concept_questions"]]


def concept_reply() -> BlindAnswers:
    for r in DATA["replies"]:
        answers = BlindAnswers.model_validate_json(r["text"])
        if {a.question for a in answers.answers} == {"A", "B", "C"}:
            return answers
    raise AssertionError("no recorded reply for the three questions")


def test_recorded_replies_are_from_the_check_model_and_parse():
    assert all(r["model"] == "gemini-4-hydrogen" for r in DATA["replies"])
    assert all(BlindAnswers.model_validate_json(r["text"]).answers for r in DATA["replies"])


def test_the_real_checker_agrees_with_the_real_key_on_all_three_questions():
    verdicts = compare(QUESTIONS, concept_reply())
    assert {p: v.agrees for p, v in verdicts.items()} == {"A": True, "B": True, "C": True}
    assert all(next_step(round_number=1, agrees=v.agrees) == "keep" for v in verdicts.values())


@pytest.mark.parametrize("purpose", ["A", "B", "C"])
def test_a_wrong_key_against_the_real_reply_is_caught_then_rewritten_then_dropped(purpose):
    """Flip the key of one question: the same real reply now disagrees, which must lead to rewrite, then drop."""
    q = next(x for x in QUESTIONS if x.purpose == purpose)
    wrong_id = next(o.id for o in q.options if o.id not in q.correct)
    tampered = [x if x.purpose != purpose else x.model_copy(update={"correct": [wrong_id]}) for x in QUESTIONS]
    verdict = compare(tampered, concept_reply())[purpose]
    assert not verdict.agrees and verdict.got == sorted(q.correct)
    assert next_step(round_number=1, agrees=False) == "rewrite"
    assert next_step(round_number=2, agrees=False) == "drop"
