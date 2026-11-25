"""Known slips in wrong numeric answers (PRD 2.6)."""

import math
from collections.abc import Iterable

from core.schemas import NumberMistake, NumberMistakeKind

REL_TOL = 1e-3


def _close(a: float, b: float) -> bool:
    return math.isclose(a, b, rel_tol=REL_TOL)


def _is_power_of_ten(ratio: float) -> bool:
    exponent = round(math.log10(ratio))
    return exponent != 0 and _close(ratio, 10.0**exponent)


def detect_number_mistakes(
    answer: float, key: float, known_factors: Iterable[float] = ()
) -> list[NumberMistake]:
    """Slips that explain a wrong numeric answer. Empty when correct or unexplained."""
    if not (math.isfinite(answer) and math.isfinite(key)) or answer == 0 or key == 0:
        return []
    if _close(answer, key):
        return []

    magnitude = abs(answer / key)
    if not 0 < magnitude < math.inf:  # ratio overflowed or underflowed
        return []
    flipped = answer * key < 0

    if _close(magnitude, 1):
        return [NumberMistake(kind=NumberMistakeKind.SIGN_ERROR)]

    if _is_power_of_ten(magnitude):
        scale = NumberMistake(kind=NumberMistakeKind.POWER_OF_TEN, factor=magnitude)
    else:
        factor = next(
            (f for f in known_factors if f > 0 and (_close(magnitude, f) or _close(magnitude, 1 / f))),
            None,
        )
        if factor is None:
            return []
        scale = NumberMistake(kind=NumberMistakeKind.OFF_BY_FACTOR, factor=factor)

    # A flipped sign on top of a scale slip is two slips, reported together.
    return [NumberMistake(kind=NumberMistakeKind.SIGN_ERROR), scale] if flipped else [scale]
