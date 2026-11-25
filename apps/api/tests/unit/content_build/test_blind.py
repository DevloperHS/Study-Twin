from content_build.blind import compare, next_step
from content_build.drafts import BlindAnswer, BlindAnswers, OptionDraft, QuestionDraft


def q(purpose, correct, n=4):
    ids = "abcde"[:n]
    return QuestionDraft(purpose=purpose, scenario="s", prompt="p", options=[OptionDraft(id=i, text=i) for i in ids],
                         correct=correct, wrong_beliefs=[], explanation="e", claims=[])


def answers(**by_purpose):
    return BlindAnswers(answers=[BlindAnswer(question=p, working="w", selected=sel) for p, sel in by_purpose.items()])


def test_same_set_in_any_order_agrees():
    verdicts = compare([q("B", ["a", "c"], 5)], answers(B=["c", "a"]))
    assert verdicts["B"].agrees


def test_different_set_disagrees_and_says_what_was_expected_and_got():
    v = compare([q("A", ["b"])], answers(A=["c"]))["A"]
    assert not v.agrees and v.expected == ["b"] and v.got == ["c"]


def test_a_subset_or_superset_disagrees_on_msq():
    assert not compare([q("B", ["a", "c"], 5)], answers(B=["a"]))["B"].agrees
    assert not compare([q("B", ["a", "c"], 5)], answers(B=["a", "c", "d"]))["B"].agrees


def test_missing_answer_or_unknown_option_disagrees():
    assert not compare([q("A", ["a"])], answers())["A"].agrees
    assert not compare([q("A", ["a"])], answers(A=["a", "z"]))["A"].agrees


def test_repeated_option_ids_do_not_change_the_set():
    assert compare([q("A", ["a"])], answers(A=["a", "a"]))["A"].agrees


def test_next_step_follows_the_rule_keep_rewrite_once_then_drop():
    assert next_step(round_number=1, agrees=True) == "keep"
    assert next_step(round_number=1, agrees=False) == "rewrite"
    assert next_step(round_number=2, agrees=True) == "keep"
    assert next_step(round_number=2, agrees=False) == "drop"
