import json
import math

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from content_topic.widgets import (
    CONCEPT_MAP,
    WIDGET_SCHEMA_DIR,
    check_params,
    is_unsafe_text,
    load_widget_schemas,
    unsafe_strings,
)

TANGENT = "maths.tangent-explorer"


@pytest.fixture(scope="module")
def tangent():
    schemas, issues = load_widget_schemas()
    assert not issues
    return schemas[TANGENT]


def test_the_seed_schema_is_loaded_by_widget_id():
    schemas, issues = load_widget_schemas()
    assert TANGENT in schemas and not issues
    assert (WIDGET_SCHEMA_DIR / f"{TANGENT}.params.schema.json").is_file()


def test_every_schema_file_in_the_folder_is_loaded(tmp_path):
    for wid in ("physics.field-viewer", "bio.step-animation"):
        (tmp_path / f"{wid}.params.schema.json").write_text(json.dumps({"type": "object"}), encoding="utf-8")
    schemas, issues = load_widget_schemas(tmp_path)
    assert set(schemas) == {"physics.field-viewer", "bio.step-animation"} and not issues


def test_a_missing_folder_means_no_widgets(tmp_path):
    assert load_widget_schemas(tmp_path / "none") == ({}, [])


def test_broken_schema_files_are_reported(tmp_path):
    (tmp_path / "a.one.params.schema.json").write_text("{not json", encoding="utf-8")
    (tmp_path / "a.two.params.schema.json").write_text(json.dumps({"type": "object", "$ref": "#/x"}), encoding="utf-8")
    (tmp_path / "a.three.params.schema.json").write_text(json.dumps({"type": "string"}), encoding="utf-8")
    schemas, issues = load_widget_schemas(tmp_path)
    assert schemas == {} and {i.code for i in issues} == {"widget_schema_invalid"} and len(issues) == 3


GOOD = {"function": "x2", "x": 1.0, "h": 0.5}


def test_a_good_param_set_passes(tangent):
    assert check_params(tangent, GOOD) == []


@pytest.mark.parametrize("bad", [
    {"function": "x2", "x": 1.0},                                  # missing h
    {**GOOD, "extra": 1},                                          # unknown key
    {**GOOD, "function": "tan(x)"},                                # not on the whitelist
    {**GOOD, "x": "1"},                                            # wrong type
    {**GOOD, "x": True},                                           # a bool is not a number
    {**GOOD, "h": float("nan")},
    {**GOOD, "h": float("inf")},
])
def test_bad_params_fail(tangent, bad):
    assert check_params(tangent, bad)


def test_partial_check_ignores_missing_keys_only(tangent):
    assert check_params(tangent, {"h": 1.0}, partial=True) == []
    assert check_params(tangent, {"h": 9.0}, partial=True)


@settings(max_examples=200)
@given(st.floats(min_value=-3, max_value=3, allow_nan=False), st.floats(min_value=0.001, max_value=2, allow_nan=False),
       st.sampled_from(["x2", "x3", "sinx", "ex"]))
def test_every_in_range_value_is_accepted(tangent, x, h, fn):
    assert check_params(tangent, {"function": fn, "x": x, "h": h}) == []


@settings(max_examples=200)
@given(st.one_of(st.floats(max_value=-3.0001, allow_nan=False, allow_infinity=True),
                 st.floats(min_value=3.0001, allow_nan=False, allow_infinity=True)))
def test_every_out_of_range_x_is_rejected(tangent, x):
    assert check_params(tangent, {**GOOD, "x": x})


@settings(max_examples=200)
@given(st.one_of(st.floats(max_value=0.00099, allow_nan=False, allow_infinity=True),
                 st.floats(min_value=2.0001, allow_nan=False, allow_infinity=True)))
def test_every_out_of_range_h_is_rejected(tangent, h):
    assert check_params(tangent, {**GOOD, "h": h})


@pytest.mark.parametrize("text", [
    "<b>hi</b>", "a < b", "javascript:alert(1)", "JavaScript:void 0", " java\tscript : x", "<script>x</script>",
    "onerror=alert(1)", "onclick = go()", "eval(x)", "new Function('x')", "${secret}", "data:text/html;base64,AAAA",
    "x => x", "window.location", "document.cookie", "import('x')", "&lt;script&gt;", "&#60;b&#62;", "%3Cscript%3E",
])
def test_script_like_strings_are_unsafe(text):
    assert is_unsafe_text(text)


@pytest.mark.parametrize("text", ["x squared", "the slope at x = 1", "Move the point closer.", "f(x) = x^2", ""])
def test_plain_text_is_fine(text):
    assert not is_unsafe_text(text)


def test_unsafe_strings_looks_in_keys_lists_and_nested_values():
    assert unsafe_strings({"a": ["fine", {"b": "<i>"}]}) == ["<i>"]
    assert unsafe_strings({"<k>": 1}) == ["<k>"]
    assert unsafe_strings({"a": [1, 2.5, None, True, "ok"]}) == []


def test_unsupported_schema_keyword_is_refused_rather_than_ignored(tmp_path):
    (tmp_path / "a.one.params.schema.json").write_text(json.dumps({"type": "object", "if": {}}), encoding="utf-8")
    schemas, issues = load_widget_schemas(tmp_path)
    assert not schemas and "if" in issues[0].message


def test_concept_map_is_a_built_in_with_no_schema_file():
    assert CONCEPT_MAP == "core.concept-map"
    assert not (WIDGET_SCHEMA_DIR / f"{CONCEPT_MAP}.params.schema.json").exists()
    assert math.isfinite(1)
