"""Blind-check decisions (PRD 4.2 step 5). Pure: the checker solved the question without the key; did it agree?"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from content_build.drafts import BlindAnswers, QuestionDraft

Step = Literal["keep", "rewrite", "drop"]


@dataclass(frozen=True)
class Verdict:
    agrees: bool
    expected: list[str]
    got: list[str] | None  # None: the checker gave no answer for this question


def compare(questions: list[QuestionDraft], answers: BlindAnswers) -> dict[str, Verdict]:
    """Per purpose letter. Agreement means exactly the same set of option ids as the key."""
    given = {a.question.strip().upper(): a for a in answers.answers}
    verdicts: dict[str, Verdict] = {}
    for q in questions:
        expected = sorted(set(q.correct))
        answer = given.get(q.purpose)
        if answer is None:
            verdicts[q.purpose] = Verdict(False, expected, None)
            continue
        got = sorted(set(answer.selected))
        valid = set(got) <= {o.id for o in q.options}
        verdicts[q.purpose] = Verdict(valid and got == expected, expected, got)
    return verdicts


def next_step(*, round_number: int, agrees: bool) -> Step:
    """Agreement keeps the question. Disagreement rewrites once; still disagreeing after the rewrite drops it."""
    if agrees:
        return "keep"
    return "rewrite" if round_number == 1 else "drop"
