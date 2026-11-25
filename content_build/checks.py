"""Code checks (PRD 2.5, 4.2 step 4): re-compute every number, equation and unit in a question with sympy and pint.

Pure functions. A claim is a statement code can decide. An option is correct if and only if its claim is true.
"""

from __future__ import annotations

import math
import re

import pint
import sympy
from sympy.parsing.sympy_parser import (
    convert_xor,
    implicit_multiplication_application,
    standard_transformations,
)
from sympy.parsing.sympy_parser import (
    parse_expr as _sympy_parse,
)

from content_build.drafts import Claim, LessonDraft, QuestionDraft

PURPOSE_OPTIONS = {"A": 4, "B": 5, "C": 5}
KINDS = ("derivative", "equal", "value", "critical_points", "units")
_FUNCS = {
    "sin": sympy.sin, "cos": sympy.cos, "tan": sympy.tan, "cot": sympy.cot, "sec": sympy.sec, "csc": sympy.csc,
    "asin": sympy.asin, "acos": sympy.acos, "atan": sympy.atan, "sinh": sympy.sinh, "cosh": sympy.cosh,
    "tanh": sympy.tanh, "exp": sympy.exp, "log": sympy.log, "ln": sympy.log, "sqrt": sympy.sqrt, "Abs": sympy.Abs,
}
_CONSTS = {"pi": sympy.pi, "e": sympy.E, "E": sympy.E}
_GREEK = {"theta", "alpha", "beta", "phi", "omega", "rho"}
_NAME = re.compile(r"[A-Za-z_][A-Za-z_0-9]*")
_TRANSFORMS = standard_transformations + (convert_xor, implicit_multiplication_application)
_UREG = pint.UnitRegistry()
_GLOBALS: dict[str, object] = {}
exec("from sympy import *", _GLOBALS)  # the parser needs Integer, Float, Symbol; names in the text are whitelisted
_SAMPLES = (0.37, 0.91, 1.3, 1.77, 2.31, 2.9)


class ClaimError(ValueError):
    """The claim cannot be checked (does not parse, unknown kind, bad units). The question is rejected."""


def parse_expr(text: str) -> sympy.Expr:
    text = text.strip()
    if not text or re.search(r"[;\[\]{}'\"`\\]|\.\s*[A-Za-z_]|__", text):
        raise ClaimError(f"not a plain maths expression: {text[:40]!r}")
    scope: dict[str, object] = {**_FUNCS, **_CONSTS}
    for name in _NAME.findall(text):
        if name in scope:
            continue
        if len(name) == 1 or name in _GREEK:
            scope[name] = sympy.Symbol(name)
        else:
            raise ClaimError(f"name {name!r} is not allowed (use single letters, write x*y not xy)")
    try:
        out = _sympy_parse(text, local_dict=scope, global_dict=dict(_GLOBALS), transformations=_TRANSFORMS)
    except Exception as exc:  # sympy raises many types on bad input
        raise ClaimError(f"cannot parse {text[:40]!r}: {type(exc).__name__}") from None
    if not isinstance(out, sympy.Expr):
        raise ClaimError(f"{text[:40]!r} is not an expression")
    return out


def _numbers_equal(a: sympy.Expr, b: sympy.Expr) -> bool:
    free = sorted(a.free_symbols | b.free_symbols, key=str)
    tested = 0
    for i, base in enumerate(_SAMPLES):
        point = {s: base + 0.173 * j + 0.05 * i for j, s in enumerate(free)}
        try:
            va, vb = complex(a.subs(point)), complex(b.subs(point))
        except (TypeError, ValueError, ZeroDivisionError):
            continue
        if not (all(map(math.isfinite, (va.real, va.imag, vb.real, vb.imag)))):
            continue
        tested += 1
        if abs(va - vb) > 1e-7 * max(1.0, abs(va), abs(vb)):
            return False
    return tested >= 2


def _same(a: sympy.Expr, b: sympy.Expr) -> bool:
    if sympy.simplify(a - b) == 0:
        return True
    return _numbers_equal(a, b)


def _symbol(claim: Claim, expr: sympy.Expr) -> sympy.Symbol:
    if claim.var.strip():
        return sympy.Symbol(claim.var.strip())
    free = sorted(expr.free_symbols, key=str)
    if len(free) != 1:
        raise ClaimError("var is needed when the expression has not exactly one variable")
    return free[0]


def parse_number(text: str) -> float:
    value = parse_expr(text)
    try:
        return float(value.evalf())
    except (TypeError, ValueError):
        raise ClaimError(f"{text[:30]!r} is not a number") from None


def _assignments(at: str) -> dict[sympy.Symbol, float]:
    out: dict[sympy.Symbol, float] = {}
    for part in filter(None, (p.strip() for p in at.split(","))):
        name, sep, value = part.partition("=")
        if not sep or not name.strip():
            raise ClaimError(f"bad point {part!r}; write x=2")
        out[sympy.Symbol(name.strip())] = parse_number(value)
    return out


def _derivative(c: Claim) -> bool:
    expr = parse_expr(c.expr)
    v = _symbol(c, expr)
    return _same(sympy.diff(expr, v, max(c.order, 1)), parse_expr(c.claimed))


def _equal(c: Claim) -> bool:
    return _same(parse_expr(c.expr), parse_expr(c.claimed))


def _value(c: Claim) -> bool:
    expr = parse_expr(c.expr)
    if c.order > 0:
        expr = sympy.diff(expr, _symbol(c, expr), c.order)
    point = _assignments(c.at)
    try:
        actual = float(expr.subs(point).evalf())
    except (TypeError, ValueError, ZeroDivisionError):
        raise ClaimError("the value is not a finite real number") from None
    if not math.isfinite(actual):
        raise ClaimError("the value is not a finite real number")
    claimed = parse_number(c.claimed)
    return abs(actual - claimed) <= max(c.tolerance, 1e-6 * max(1.0, abs(claimed)))


def _critical_points(c: Claim) -> bool:
    expr = parse_expr(c.expr)
    v = _symbol(c, expr)
    solutions = sympy.solveset(sympy.diff(expr, v), v, sympy.S.Reals)
    if not isinstance(solutions, sympy.FiniteSet):
        raise ClaimError("the stationary points are not a finite set")
    actual = sorted(float(s.evalf()) for s in solutions)
    claimed = sorted(parse_number(p) for p in c.claimed.split(",") if p.strip())
    return len(actual) == len(claimed) and all(abs(a - b) < 1e-6 for a, b in zip(actual, claimed, strict=True))


def _quantity(text: str) -> pint.Quantity:
    try:
        return _UREG.parse_expression(text)
    except Exception as exc:
        raise ClaimError(f"cannot read quantity {text[:40]!r}: {type(exc).__name__}") from None


def _units(c: Claim) -> bool:
    actual, claimed = _quantity(c.expr), _quantity(c.claimed)
    if not isinstance(actual, pint.Quantity) or not isinstance(claimed, pint.Quantity):
        raise ClaimError("units claim needs quantities with units")
    if actual.dimensionality != claimed.dimensionality:
        return False
    got = actual.to(claimed.units).magnitude
    return abs(got - claimed.magnitude) <= max(c.tolerance, 1e-6 * max(1.0, abs(claimed.magnitude)))


_EVALUATORS = {"derivative": _derivative, "equal": _equal, "value": _value, "critical_points": _critical_points,
               "units": _units}


def evaluate_claim(claim: Claim) -> bool:
    """True or False by computation. Raises ClaimError when it cannot be decided."""
    evaluator = _EVALUATORS.get(claim.kind)
    if evaluator is None:
        raise ClaimError(f"unknown claim kind {claim.kind!r}")
    return evaluator(claim)


# ---- whole questions ----------------------------------------------------------------------------------------------

def _structure_problems(q: QuestionDraft) -> list[str]:
    problems: list[str] = []
    want = PURPOSE_OPTIONS.get(q.purpose)
    if want is None:
        return [f"purpose {q.purpose!r} is not A, B or C"]
    ids = [o.id for o in q.options]
    if len(ids) != want or ids != list("abcde"[:want]):
        problems.append(f"question {q.purpose} needs {want} options with ids {''.join('abcde'[:want])}, got {ids}")
        return problems
    if len({" ".join(o.text.casefold().split()) for o in q.options}) != want or any(not o.text.strip() for o in q.options):
        problems.append("options are empty or duplicate texts")
    if not q.scenario.strip() or not q.prompt.strip():
        problems.append("scenario or prompt is empty")
    correct = set(q.correct)
    if len(correct) != len(q.correct) or not correct <= set(ids):
        problems.append("correct holds unknown or repeated option ids")
        return problems
    if q.purpose == "A" and len(correct) != 1:
        problems.append("an A question needs exactly one correct option")
    if q.purpose != "A" and not 1 <= len(correct) <= want - 1:
        problems.append(f"a {q.purpose} question needs one to {want - 1} correct options and at least one wrong option")
        return problems
    wrong = set(ids) - correct
    belief_options = [b.option for b in q.wrong_beliefs]
    if any(o in correct for o in belief_options):
        problems.append("a correct option is linked to a wrong belief")
    if set(belief_options) != wrong or len(belief_options) != len(set(belief_options)):
        problems.append(f"every wrong option needs exactly one named wrong belief (wrong options: {sorted(wrong)})")
    if any(not b.belief_name.strip() for b in q.wrong_beliefs):
        problems.append("a wrong belief has no name")
    if not q.explanation.strip():
        problems.append("no explanation")
    return problems


def _claim_problems(q: QuestionDraft, computational: bool) -> list[str]:
    problems: list[str] = []
    ids = {o.id for o in q.options}
    if computational and q.purpose == "A" and not q.claims:
        problems.append("a computational A question needs claims (computed statements for its options)")
    for claim in q.claims:
        label = f"option {claim.option}" if claim.option else "key value"
        if claim.option and claim.option not in ids:
            problems.append(f"claim names unknown option {claim.option!r}")
            continue
        try:
            truth = evaluate_claim(claim)
        except ClaimError as exc:
            problems.append(f"claim for {label} cannot be checked: {exc}")
            continue
        except Exception as exc:  # a sympy or pint failure is also a rejected claim, never a crash
            problems.append(f"claim for {label} cannot be checked: {type(exc).__name__}")
            continue
        if not claim.option:
            if not truth:
                problems.append("the key's number does not match the computed value")
        elif truth != (claim.option in q.correct):
            problems.append(
                f"{label} is in the key as {'correct' if claim.option in q.correct else 'wrong'} "
                f"but its claim computes as {'true' if truth else 'false'}")
    return problems


def question_problems(q: QuestionDraft, computational: bool) -> list[str]:
    """Everything wrong with one drafted question; empty means the code checks pass."""
    problems = _structure_problems(q)
    if not problems:
        problems += _claim_problems(q, computational)
    return problems


_STOP = {"a", "an", "the", "of", "to", "in", "on", "at", "and", "is", "are", "for", "with", "by", "it", "its", "as"}


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z]+", text.casefold()) if w not in _STOP and len(w) > 2}


def scenarios_problems(questions: list[QuestionDraft], threshold: float = 0.5) -> dict[str, list[str]]:
    """A, B and C never reuse a scenario: reject near-identical scenario text. The later question is blamed."""
    problems: dict[str, list[str]] = {}
    for i, a in enumerate(questions):
        for b in questions[i + 1:]:
            wa, wb = _words(a.scenario), _words(b.scenario)
            if wa and wb and len(wa & wb) / len(wa | wb) > threshold:
                problems.setdefault(b.purpose, []).append(
                    f"the scenario is nearly the same as question {a.purpose}'s; use a different real-world setting")
    return problems


def lesson_problems(lesson: LessonDraft) -> list[str]:
    problems: list[str] = []
    if len(lesson.blocks) < 5:
        problems.append(f"lesson has {len(lesson.blocks)} blocks, needs at least 5")
    for n, b in enumerate(lesson.blocks, start=1):
        if not b.body.strip():
            problems.append(f"block {n} is empty")
        elif b.kind not in ("text", "formula"):
            problems.append(f"block {n} has kind {b.kind!r}")
        elif b.kind == "text" and b.body.count("$") % 2:
            problems.append(f"block {n} has an unclosed $ ... $")
        elif b.kind == "formula" and "$" in b.body:
            problems.append(f"block {n} is a formula block but holds dollar signs")
    return problems
