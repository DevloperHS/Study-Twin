import json

from content_build.drafts import BlindAnswers, LessonDraft, OverviewDraft, QuestionsDraft


def _walk(node, found):
    if isinstance(node, dict):
        for k, v in node.items():
            found.add(k)
            _walk(v, found)
    elif isinstance(node, list):
        for v in node:
            _walk(v, found)


def test_reply_schemas_stay_inside_what_the_model_api_accepts():
    """Flat models: no free-form dicts (additionalProperties) and no default values in the JSON Schema."""
    for model in (OverviewDraft, LessonDraft, QuestionsDraft, BlindAnswers):
        keys: set[str] = set()
        _walk(model.model_json_schema(), keys)
        assert "additionalProperties" not in keys, model.__name__
        assert "default" not in keys, model.__name__


def test_questions_draft_round_trips_json():
    raw = {
        "questions": [{
            "purpose": "A", "scenario": "s", "prompt": "p",
            "options": [{"id": "a", "text": "x"}], "correct": ["a"],
            "wrong_beliefs": [{"option": "b", "belief_name": "n", "belief_description": "d"}],
            "explanation": "e",
            "claims": [{"option": "a", "kind": "value", "expr": "x**2", "var": "x", "claimed": "4", "at": "x=2",
                        "order": 0, "tolerance": 0.0, "unit": ""}],
        }]
    }
    parsed = QuestionsDraft.model_validate_json(json.dumps(raw))
    assert parsed.questions[0].claims[0].claimed == "4"
