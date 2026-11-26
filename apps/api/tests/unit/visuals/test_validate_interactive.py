"""The validator on real files in a temporary content tree."""

import json

import pytest

from content_topic.validate import validate_tree
from tests.unit.content_topic.builders import write_chapter
from tests.unit.visuals.builders import chapter_with_interactive

GRAPH = {"vx.one": [], "vx.two": ["vx.one"]}


def codes(tmp_path, widget_dir=None, **over):
    root = tmp_path / "content"
    write_chapter(root, "maths", "vx-ch", chapter_with_interactive("maths", "vx-ch", GRAPH, **over))
    return [i.code for i in validate_tree(root, widget_dir)]


def test_a_valid_interactive_block_passes(tmp_path):
    assert codes(tmp_path) == []


def test_the_concept_map_needs_no_schema_file(tmp_path):
    assert codes(tmp_path, widget="core.concept-map", params={"chapter": "vx-ch"}) == []


def test_concept_map_params_are_still_checked(tmp_path):
    assert codes(tmp_path, widget="core.concept-map", params={"chapter": "Not An Id"}) == ["bad_params"]
    assert codes(tmp_path, widget="core.concept-map", params={"free": 1}) == ["bad_params"]


def test_unknown_widget_is_rejected(tmp_path):
    assert codes(tmp_path, widget="physics.not-built-yet") == ["unknown_widget"]


@pytest.mark.parametrize("params", [
    {"function": "x2", "x": 99, "h": 0.5},
    {"function": "x2", "x": 1, "h": 0},
    {"function": "cosx", "x": 1, "h": 0.5},
    {"function": "x2", "x": 1},
    {"function": "x2", "x": 1, "h": 0.5, "extra": 1},
])
def test_params_out_of_range_or_shape_are_rejected(tmp_path, params):
    assert codes(tmp_path, params=params) == ["bad_params"]


@pytest.mark.parametrize("over", [
    {"params": {"function": "<script>x</script>", "x": 1, "h": 0.5}},
    {"caption": "Click <b>here</b>"},
    {"description": "javascript:alert(1)"},
    {"fallback": {"steps": ["ok", "onerror=alert(1)"]}},
])
def test_script_like_text_is_rejected_anywhere_in_the_block(tmp_path, over):
    assert "unsafe_text" in codes(tmp_path, **over)


def test_missing_fallback_is_a_parse_error(tmp_path):
    files = chapter_with_interactive("maths", "vx-ch", GRAPH)
    del files["lessons"]["blocks"][-1]["fallback"]
    write_chapter(tmp_path / "content", "maths", "vx-ch", files)
    assert [i.code for i in validate_tree(tmp_path / "content")] == ["parse_error"]


def test_belief_starts_must_name_a_belief_of_the_same_concept_and_be_valid(tmp_path):
    ok = {"vx.one.qa.bel-b": {"h": 1.5}}
    assert codes(tmp_path, belief_starts=ok) == []
    assert codes(tmp_path, belief_starts={"nope": {"h": 1.0}}) == ["unknown_belief"]
    assert codes(tmp_path, belief_starts={"vx.two.qa.bel-b": {"h": 1.0}}) == ["belief_concept_mismatch"]
    assert codes(tmp_path, belief_starts={"vx.one.qa.bel-b": {"h": 50}}) == ["bad_start"]
    assert codes(tmp_path, belief_starts={"vx.one.qa.bel-b": {"zoom": 1}}) == ["bad_start"]


def test_approved_interactive_block_needs_a_named_reviewer(tmp_path):
    files = chapter_with_interactive("maths", "vx-ch", GRAPH)
    files["lessons"]["blocks"][-1].update(status="approved", approved_by=None)
    write_chapter(tmp_path / "content", "maths", "vx-ch", files)
    assert [i.code for i in validate_tree(tmp_path / "content")] == ["approved_without_reviewer"]


def test_a_bad_schema_file_is_reported_and_blocks_using_it_fail(tmp_path):
    wd = tmp_path / "w"
    wd.mkdir()
    (wd / "maths.tangent-explorer.params.schema.json").write_text(json.dumps({"type": "object", "oneOf": []}),
                                                                   encoding="utf-8")
    assert codes(tmp_path, widget_dir=wd) == ["widget_schema_invalid", "unknown_widget"]
