import pytest
import sympy
from hypothesis import given, settings
from hypothesis import strategies as st

from content_build.checks import (
    ClaimError,
    evaluate_claim,
    lesson_problems,
    parse_expr,
    question_problems,
    scenarios_problems,
)
from content_build.drafts import Claim, OptionDraft, QuestionDraft, WrongBelief


def claim(kind, expr="", claimed="", option="a", var="x", at="", order=0, tolerance=0.0, unit=""):
    return Claim(option=option, kind=kind, expr=expr, var=var, claimed=claimed, at=at, order=order,
                 tolerance=tolerance, unit=unit)


# ---- parser -------------------------------------------------------------------------------------------------------

def test_parse_accepts_math_with_caret_and_implicit_multiplication():
    assert sympy.simplify(parse_expr("3x^2 + sin(x)") - (3 * sympy.Symbol("x") ** 2 + sympy.sin(sympy.Symbol("x")))) == 0


def test_parse_ln_is_natural_log_and_e_is_euler():
    x = sympy.Symbol("x")
    assert sympy.simplify(parse_expr("ln(x) + e^x") - (sympy.log(x) + sympy.E**x)) == 0


@pytest.mark.parametrize("bad", ["__import__('os').system('x')", "x.__class__", "open('f')", "lambda: 1",
                                 "os", "x[0]", "foo(x)", "1; 2"])
def test_parse_rejects_anything_outside_the_whitelist(bad):
    with pytest.raises(ClaimError):
        parse_expr(bad)


# ---- claim kinds --------------------------------------------------------------------------------------------------

def test_derivative_claim_true_and_false():
    assert evaluate_claim(claim("derivative", "sin(x^2)", "2x cos(x^2)")) is True
    assert evaluate_claim(claim("derivative", "sin(x^2)", "cos(x^2)")) is False


def test_derivative_claim_second_order():
    assert evaluate_claim(claim("derivative", "x^4", "12 x^2", order=2)) is True
    assert evaluate_claim(claim("derivative", "x^4", "4 x^3", order=2)) is False


def test_equal_claim_uses_identities_not_string_match():
    assert evaluate_claim(claim("equal", "sin(x)^2 + cos(x)^2", "1")) is True
    assert evaluate_claim(claim("equal", "(x+1)^2", "x^2 + 1")) is False


def test_value_claim_with_tolerance_and_with_derivative_order():
    assert evaluate_claim(claim("value", "x^3", "8", at="x=2")) is True
    assert evaluate_claim(claim("value", "x^3", "12", at="x=2", order=1)) is True
    assert evaluate_claim(claim("value", "x^3", "8.4", at="x=2", tolerance=0.5)) is True
    assert evaluate_claim(claim("value", "x^3", "9", at="x=2")) is False


def test_value_claim_with_two_variables():
    assert evaluate_claim(claim("value", "x*y + 1", "7", at="x=2, y=3")) is True


def test_critical_points_claim():
    assert evaluate_claim(claim("critical_points", "x^3 - 3x", "-1, 1")) is True
    assert evaluate_claim(claim("critical_points", "x^3 - 3x", "0")) is False
    assert evaluate_claim(claim("critical_points", "x^2", "0, 1")) is False


def test_units_claim_checks_dimension_and_magnitude():
    assert evaluate_claim(claim("units", "3 meter / second * 2 second", "6 meter")) is True
    assert evaluate_claim(claim("units", "36 kilometer / hour", "10 meter / second")) is True
    assert evaluate_claim(claim("units", "3 meter / second * 2 second", "6 second")) is False
    assert evaluate_claim(claim("units", "3 meter / second * 2 second", "7 meter")) is False


def test_unparseable_or_unknown_kind_raises():
    with pytest.raises(ClaimError):
        evaluate_claim(claim("derivative", "sin(", "1"))
    with pytest.raises(ClaimError):
        evaluate_claim(claim("magic", "x", "x"))
    with pytest.raises(ClaimError):
        evaluate_claim(claim("units", "3 florbs", "3 florbs"))


@settings(max_examples=40, deadline=None)
@given(st.lists(st.integers(-9, 9), min_size=1, max_size=5))
def test_property_derivative_of_random_polynomial(coeffs):
    x = sympy.Symbol("x")
    poly = sum(c * x**i for i, c in enumerate(coeffs))
    derivative = sympy.diff(poly, x)
    assert evaluate_claim(claim("derivative", str(poly), str(derivative))) is True
    assert evaluate_claim(claim("derivative", str(poly), str(derivative + x**7))) is False


@settings(max_examples=30, deadline=None)
@given(st.integers(-6, 6), st.integers(-6, 6), st.integers(-6, 6))
def test_property_value_claim_matches_direct_evaluation(a, b, at):
    expr = f"{a}*x**2 + {b}*x"
    truth = a * at**2 + b * at
    assert evaluate_claim(claim("value", expr, str(truth), at=f"x={at}")) is True
    assert evaluate_claim(claim("value", expr, str(truth + 1), at=f"x={at}")) is False


# ---- whole question -----------------------------------------------------------------------------------------------

def make_a(correct="b", claims=None, **over):
    base = dict(
        purpose="A", scenario="A drone climbs along a path.", prompt="Find the slope.",
        options=[OptionDraft(id=i, text=t) for i, t in zip("abcd", ["1", "2", "3", "4"], strict=True)],
        correct=[correct],
        wrong_beliefs=[WrongBelief(option=o, belief_name=f"belief {o}", belief_description="d")
                       for o in "abcd" if o != correct],
        explanation="because",
        claims=claims or [],
    )
    base.update(over)
    return QuestionDraft(**base)


def test_valid_a_question_has_no_problems():
    assert question_problems(make_a(), computational=False) == []


def test_key_must_match_computed_claim():
    q = make_a(claims=[claim("value", "x^2", "4", option="b", at="x=2"), claim("value", "x^2", "5", option="c", at="x=2")])
    assert question_problems(q, computational=True) == []
    bad = make_a(correct="c", claims=[claim("value", "x^2", "4", option="b", at="x=2")])
    problems = question_problems(bad, computational=True)
    assert any("option b" in p and "true" in p for p in problems)


def test_computational_a_question_needs_claims():
    assert any("claim" in p for p in question_problems(make_a(), computational=True))


def test_unevaluable_claim_is_a_problem():
    q = make_a(claims=[claim("derivative", "sin(", "1", option="b")])
    assert any("cannot be checked" in p for p in question_problems(q, computational=False))


def test_structure_rules():
    assert any("options" in p for p in question_problems(make_a(options=[OptionDraft(id="a", text="1")]), False))
    assert any("exactly one" in p for p in question_problems(make_a(correct="b", **{}).model_copy(update={"correct": ["a", "b"]}), False))
    no_belief = make_a(wrong_beliefs=[])
    assert any("belief" in p for p in question_problems(no_belief, False))
    belief_on_correct = make_a()
    belief_on_correct = belief_on_correct.model_copy(update={
        "wrong_beliefs": [*belief_on_correct.wrong_beliefs, WrongBelief(option="b", belief_name="x", belief_description="")]})
    assert any("correct option" in p for p in question_problems(belief_on_correct, False))
    dup = make_a(options=[OptionDraft(id=i, text="same") for i in "abcd"])
    assert any("duplicate" in p for p in question_problems(dup, False))


def test_msq_needs_five_options_and_a_wrong_one():
    opts = [OptionDraft(id=i, text=f"t{i}") for i in "abcde"]
    ok = QuestionDraft(purpose="B", scenario="s", prompt="p", options=opts, correct=["a", "c"],
                       wrong_beliefs=[WrongBelief(option=o, belief_name=f"n{o}", belief_description="") for o in "bde"],
                       explanation="e", claims=[])
    assert question_problems(ok, False) == []
    all_correct = ok.model_copy(update={"correct": list("abcde"), "wrong_beliefs": []})
    assert any("wrong option" in p for p in question_problems(all_correct, False))


# ---- scenarios ----------------------------------------------------------------------------------------------------

def test_scenarios_must_differ():
    a = make_a(scenario="A water tank fills through a pipe while a gardener watches the level rise")
    b = a.model_copy(update={"purpose": "B"})
    c = make_a(scenario="A cyclist rolls down a ramp at the school fair").model_copy(update={"purpose": "C"})
    assert scenarios_problems([a, c]) == {}
    assert set(scenarios_problems([a, b, c])) == {"B"}


def test_lesson_problems():
    from content_build.drafts import BlockDraft, LessonDraft

    good = [BlockDraft(kind="text", body="Use $x^2$.", formula_terms=[]) for _ in range(5)]
    assert lesson_problems(LessonDraft(blocks=good)) == []
    assert any("at least 5" in p for p in lesson_problems(LessonDraft(blocks=good[:2])))
    bad = [*good[:4], BlockDraft(kind="text", body="Unclosed $x^2.", formula_terms=[])]
    assert any("unclosed" in p for p in lesson_problems(LessonDraft(blocks=bad)))
    bad = [*good[:4], BlockDraft(kind="formula", body="$x$", formula_terms=[])]
    assert any("dollar" in p for p in lesson_problems(LessonDraft(blocks=bad)))
    bad = [*good[:4], BlockDraft(kind="diagram", body="x", formula_terms=[])]
    assert any("kind" in p for p in lesson_problems(LessonDraft(blocks=bad)))
