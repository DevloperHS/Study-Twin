import json

import pytest
from pydantic import ValidationError

from content_topic.export_schema import build_schemas
from content_topic.models import LessonBlock
from tests.unit.visuals.builders import interactive_block


def test_a_valid_interactive_block_loads():
    b = LessonBlock.model_validate(interactive_block("c.one"))
    assert b.kind == "interactive" and b.widget == "maths.tangent-explorer" and b.fallback.steps
    assert b.status == "draft" and b.version == 1


@pytest.mark.parametrize("drop", ["widget", "params", "caption", "description", "fallback"])
def test_every_interactive_field_is_required(drop):
    raw = interactive_block("c.one")
    del raw[drop]
    with pytest.raises(ValidationError):
        LessonBlock.model_validate(raw)


@pytest.mark.parametrize("fallback", [{}, {"steps": []}, {"steps": ["  "]}, {"steps": ["a"], "other": 1},
                                      {"steps": ["a"], "image_ref": "http://x/y.png"}])
def test_the_fallback_needs_real_steps(fallback):
    with pytest.raises(ValidationError):
        LessonBlock.model_validate(interactive_block("c.one", fallback=fallback))


def test_fallback_with_an_image_ref_is_fine():
    LessonBlock.model_validate(interactive_block("c.one", fallback={"steps": ["a"], "image_ref": "fallbacks/x.svg"}))


@pytest.mark.parametrize("widget", ["Maths.Tangent", "tangent", "maths.", "maths.a b", ""])
def test_widget_id_shape(widget):
    with pytest.raises(ValidationError):
        LessonBlock.model_validate(interactive_block("c.one", widget=widget))


def test_interactive_has_no_body_and_other_kinds_have_no_widget_fields():
    with pytest.raises(ValidationError):
        LessonBlock.model_validate(interactive_block("c.one", body="free text"))
    with pytest.raises(ValidationError):
        LessonBlock.model_validate({"id": "c.t", "concept": "c", "kind": "text", "body": "hi", "widget": "maths.x"})
    with pytest.raises(ValidationError):
        LessonBlock.model_validate({"id": "c.t", "concept": "c", "kind": "text", "body": ""})


def test_params_must_be_an_object():
    with pytest.raises(ValidationError):
        LessonBlock.model_validate(interactive_block("c.one", params=[1, 2]))


def test_the_exported_schema_knows_the_new_kind():
    schema = json.dumps(build_schemas()["lessons"])
    assert '"interactive"' in schema and "fallback" in schema and "belief_starts" in schema
