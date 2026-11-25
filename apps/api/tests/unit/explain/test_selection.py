import pytest

from explain.schemas import SpanSelection
from explain.selection import SelectionError, check_span, formula_terms

BODY = "The chain rule says $\frac{dy}{dx} = f'(g(x)) g'(x)$ for nested functions.\nSecond line here."


def sel(start, end, kind):
    return SpanSelection(start=start, end=end, kind=kind)


def test_word_is_returned_exactly():
    assert check_span(BODY, "text", sel(4, 9, "word")) == "chain"


def test_selection_past_the_end_is_refused():
    with pytest.raises(SelectionError):
        check_span(BODY, "text", sel(0, len(BODY) + 1, "line"))


def test_empty_or_reversed_selection_is_refused():
    for s, e in [(5, 5), (9, 4)]:
        with pytest.raises(SelectionError):
            check_span(BODY, "text", sel(s, e, "word"))


def test_blank_selection_is_refused():
    with pytest.raises(SelectionError):
        check_span("a   b", "text", sel(1, 4, "line"))


def test_word_cannot_hold_spaces():
    with pytest.raises(SelectionError):
        check_span(BODY, "text", sel(4, 14, "word"))


def test_line_cannot_cross_a_newline():
    nl = BODY.index("\n")
    with pytest.raises(SelectionError):
        check_span(BODY, "text", sel(nl - 5, nl + 5, "line"))
    assert check_span(BODY, "text", sel(nl + 1, len(BODY), "line")) == "Second line here."


def test_formula_must_sit_inside_dollar_signs_in_a_text_block():
    start = BODY.index("$") + 1
    end = BODY.index("$", start)
    assert check_span(BODY, "text", sel(start, end, "formula")).startswith("\frac")
    with pytest.raises(SelectionError):
        check_span(BODY, "text", sel(0, 8, "formula"))
    with pytest.raises(SelectionError):  # runs out of the formula
        check_span(BODY, "text", sel(start, end + 5, "formula"))


def test_formula_block_allows_any_span_as_formula():
    assert check_span("x^2 + y^2", "formula", sel(0, 3, "formula")) == "x^2"


def test_diagram_block_is_refused():
    with pytest.raises(SelectionError):
        check_span("{}", "diagram", sel(0, 2, "line"))


def test_very_long_selection_is_refused():
    with pytest.raises(SelectionError):
        check_span("x" * 2000 + " y", "text", sel(0, 1500, "line"))


def test_formula_terms_in_order():
    assert formula_terms("a $x$ b $y^2$") == ["x", "y^2"]
    assert formula_terms("x^2", "formula") == ["x^2"]
