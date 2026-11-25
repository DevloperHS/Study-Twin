"""Bayesian Knowledge Tracing with confidence-weighted evidence (PRD 2.4, 2.5)."""

from core.schemas import DEFAULT_BKT, BKTParams, Confidence

# How hard one answer pushes the estimate. A wrong answer given with certainty is
# strong evidence of a wrong belief; a guess says little either way.
_WEIGHT_CORRECT = {Confidence.GUESSING: 0.5, Confidence.FAIRLY_SURE: 1.0, Confidence.CERTAIN: 1.0}
_WEIGHT_WRONG = {Confidence.GUESSING: 0.6, Confidence.FAIRLY_SURE: 1.0, Confidence.CERTAIN: 1.5}


def initial_mastery(params: BKTParams = DEFAULT_BKT) -> float:
    return params.p_init


def bkt_update(
    mastery: float,
    correct: bool,
    params: BKTParams = DEFAULT_BKT,
    confidence: Confidence = Confidence.FAIRLY_SURE,
) -> float:
    """Return the new mastery after one answer. Always inside [0, 1]."""
    if not 0.0 <= mastery <= 1.0:
        raise ValueError("mastery must be between 0 and 1")

    if correct:
        if_known, if_unknown = 1 - params.p_slip, params.p_guess
        weight = _WEIGHT_CORRECT[confidence]
    else:
        if_known, if_unknown = params.p_slip, 1 - params.p_guess
        weight = _WEIGHT_WRONG[confidence]

    # Tempered Bayes: raising each likelihood to `weight` scales the evidence.
    known = mastery * if_known**weight
    unknown = (1 - mastery) * if_unknown**weight
    total = known + unknown
    posterior = mastery if total == 0 else known / total

    learned = posterior + (1 - posterior) * params.p_learn
    return min(1.0, max(0.0, learned))
