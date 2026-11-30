"""Grading by code (PRD 2.5). Pure: no database, no clock.

Options are chosen by id. The score maths is `core.scoring`; this module only checks the shape of the
selection, maps ids to indices and names a coarse band. Error messages talk about the request, never the key.
"""

from collections.abc import Sequence

from core.schemas import AttemptResult
from core.scoring import PASS_THRESHOLD, score_mcq, score_msq


class SelectionError(ValueError):
    """The selection is malformed. The message never mentions the answer key."""


def _indices(option_ids: Sequence[str], chosen: Sequence[str]) -> list[int]:
    if len(set(chosen)) != len(chosen):
        raise SelectionError("An option was chosen more than once.")
    unknown = [c for c in chosen if c not in option_ids]
    if unknown:
        raise SelectionError("One of the chosen options is not part of this question.")
    return [option_ids.index(c) for c in chosen]


def grade(kind: str, option_ids: Sequence[str], correct_ids: Sequence[str], selected: Sequence[str]) -> AttemptResult:
    """MCQ: exactly one option, one decision. MSQ: any subset, each option one decision."""
    chosen = _indices(option_ids, selected)
    key = _indices(option_ids, list(correct_ids))
    if kind == "mcq":
        if len(chosen) != 1:
            raise SelectionError("Choose exactly one option.")
        return score_mcq(chosen[0], key[0])
    return score_msq(chosen, key, n_options=len(option_ids))


def band_for(result: AttemptResult) -> str:
    """`passed`, `almost` (some credit) or `not_yet`. Never a count of right options."""
    if result.passed:
        return "passed"
    return "almost" if 0 < result.score < PASS_THRESHOLD else "not_yet"
