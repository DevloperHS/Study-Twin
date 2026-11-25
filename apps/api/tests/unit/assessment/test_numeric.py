import pytest

from assessment.numeric import NumericError, check_numeric, parse_number

KEY = {"value": 12.5, "unit": "m/s", "tolerance": 0.01}


@pytest.mark.parametrize("text,value", [("12.5", 12.5), ("25/2", 12.5), ("1.25e1", 12.5), ("(2+3)*2.5", 12.5),
                                        ("-3", -3.0), ("5^2", 25.0), (" 7 ", 7.0)])
def test_parse_number_evaluates_plain_arithmetic(text, value):
    assert parse_number(text) == pytest.approx(value)


@pytest.mark.parametrize("text", ["", "abc", "__import__('os')", "2**3**4", "9^9^9", "x+1", "1/0", "1e999999",
                                  "open('f')", "1;2", "5" * 60])
def test_parse_number_refuses_anything_but_a_number(text):
    with pytest.raises(NumericError):
        parse_number(text)


def test_exact_and_within_tolerance_is_correct():
    assert check_numeric("12.5", "m/s", KEY).correct
    assert check_numeric("12.55", "m/s", KEY).correct
    assert not check_numeric("12.8", "m/s", KEY).correct


def test_units_are_converted_not_compared_as_text():
    assert check_numeric("45", "km/h", KEY).correct  # 45 km/h = 12.5 m/s
    assert check_numeric("1250", "cm/s", KEY).correct


def test_wrong_dimension_or_unknown_unit_is_wrong_not_an_error():
    assert not check_numeric("12.5", "kg", KEY).correct
    assert not check_numeric("12.5", "bananas", KEY).correct
    assert not check_numeric("12.5", None, KEY).correct  # unit missing


def test_unitless_key_needs_no_unit():
    assert check_numeric("3", None, {"value": 3}).correct


def test_value_in_key_unit_is_reported_for_slip_detection():
    result = check_numeric("125", "m/s", KEY)
    assert not result.correct and result.value == pytest.approx(125)
    assert check_numeric("125000", "mm/s", KEY).value == pytest.approx(125)


def test_bad_number_text_is_an_error_for_the_caller_to_report():
    with pytest.raises(NumericError):
        check_numeric("twelve", "m/s", KEY)
