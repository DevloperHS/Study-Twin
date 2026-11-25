"""Grading by code (PRD 2.5). Results never reveal how many options were right."""

from collections.abc import Collection

from core.schemas import AttemptResult

MSQ_OPTIONS = 5
PASS_THRESHOLD = 0.6


def score_mcq(selected: int | None, correct: int) -> AttemptResult:
    right = selected is not None and selected == correct
    return AttemptResult(score=1.0 if right else 0.0, passed=right)


def score_msq(
    selected: Collection[int], correct: Collection[int], n_options: int = MSQ_OPTIONS
) -> AttemptResult:
    """Each option is one decision: right +1, wrong -1, floored at 0, over n_options."""
    chosen, key = set(selected), set(correct)
    for index in chosen | key:
        if not 0 <= index < n_options:
            raise ValueError(f"option index {index} is outside 0..{n_options - 1}")
    wrong = len(chosen ^ key)
    net = (n_options - wrong) - wrong
    return AttemptResult(
        score=max(0, net) / n_options,
        passed=5 * net >= 3 * n_options,  # net / n_options >= 0.6, in integers
    )
