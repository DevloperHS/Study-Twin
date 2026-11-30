"""Numeric answers (PRD 2.5): code works out the number and checks it, units included. Pure.

The number is parsed with sympy after a character whitelist, so no names or calls can reach it.
Units are converted with pint, so "45 km/h" matches a key of 12.5 m/s.
"""

import math
import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import pint
import sympy

MAX_LENGTH = 40
DEFAULT_TOLERANCE = 0.01  # relative
_ALLOWED = re.compile(r"[0-9eE+\-*/^(). ]+")
_POWER = re.compile(r"\*\*|\^")
_BIG_EXPONENT = re.compile(r"[eE]\s*[+-]?\s*\d{4,}")  # 1e999999 would take sympy a minute
_SMALL_POWER = re.compile(r"(\*\*|\^)\s*-?\d{1,2}(?![\d.])")


class NumericError(ValueError):
    """The text is not a usable number."""


@dataclass(frozen=True, slots=True)
class NumericCheck:
    correct: bool
    value: float | None  # the answer in the key's unit, when it could be converted


@lru_cache(maxsize=1)
def _units() -> pint.UnitRegistry:
    return pint.UnitRegistry()


def parse_number(text: str) -> float:
    text = text.strip()
    if not text or len(text) > MAX_LENGTH or not _ALLOWED.fullmatch(text):
        raise NumericError("That is not a number.")
    powers = _POWER.findall(text)
    if len(powers) > 1 or (powers and not _SMALL_POWER.search(text)) or _BIG_EXPONENT.search(text):
        raise NumericError("That is not a number.")
    try:
        value = float(sympy.sympify(text.replace("^", "**"), evaluate=True))
    except (sympy.SympifyError, TypeError, ValueError, OverflowError, ZeroDivisionError, SyntaxError):
        raise NumericError("That is not a number.") from None
    if not math.isfinite(value):
        raise NumericError("That is not a number.")
    return value


def _to_key_unit(value: float, unit: str | None, key_unit: str | None) -> float | None:
    """The value in the key's unit, or None when the units do not fit (wrong dimension, unknown, missing)."""
    if not key_unit:
        return value if not unit else None
    if not unit or len(unit) > 30:
        return None
    try:
        return float(_units().Quantity(value, unit).to(key_unit).magnitude)
    except Exception:  # pint raises several kinds (undefined unit, dimensionality, parse); all mean "no fit"
        return None


def check_numeric(text: str, unit: str | None, key: dict[str, Any]) -> NumericCheck:
    """Compare a typed answer with the key `{"value", "unit"?, "tolerance"?}`. Raises NumericError on bad text."""
    value = _to_key_unit(parse_number(text), unit, key.get("unit"))
    if value is None:
        return NumericCheck(False, None)
    tolerance = float(key.get("tolerance", DEFAULT_TOLERANCE))
    return NumericCheck(math.isclose(value, float(key["value"]), rel_tol=tolerance, abs_tol=1e-9), value)
