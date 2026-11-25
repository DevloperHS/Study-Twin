import ast
from datetime import UTC, datetime
from pathlib import Path

import pytest
from pydantic import ValidationError

from core.schemas import (
    DEFAULT_BKT,
    AttemptResult,
    BKTParams,
    Confidence,
    ConceptState,
    Evidence,
    QuestionPurpose,
)

CORE_DIR = Path(__file__).resolve().parents[3] / "core"
FORBIDDEN = {"db", "llm", "web", "fastapi", "sqlalchemy", "starlette", "httpx", "requests",
             "identity_consent", "content_topic", "assessment", "learner_model", "revision",
             "misconception", "search", "explain", "events_audit", "google", "alembic"}


def test_core_imports_nothing_forbidden():
    offenders = []
    for path in CORE_DIR.glob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom):
                if node.level:
                    continue
                names = [node.module or ""]
            else:
                continue
            offenders += [f"{path.name}: {n}" for n in names if n.split(".")[0] in FORBIDDEN]
    assert offenders == []


def test_state_values_are_stable_strings():
    assert [s.value for s in ConceptState] == ["not_seen", "shaky", "understood", "solid"]


def test_bkt_params_validate_range_and_are_frozen():
    with pytest.raises(ValidationError):
        BKTParams(p_init=1.2, p_learn=0.1, p_slip=0.1, p_guess=0.2)
    with pytest.raises(ValidationError):
        BKTParams(p_init=0.3, p_learn=0.1, p_slip=0.6, p_guess=0.5)
    with pytest.raises(ValidationError):
        DEFAULT_BKT.p_init = 0.5


def test_evidence_is_frozen_and_requires_fields():
    ev = Evidence(
        question_id="q1", concept_id="chain-rule", purpose=QuestionPurpose.C, correct=False,
        confidence=Confidence.CERTAIN, occurred_at=datetime(2026, 1, 1, tzinfo=UTC),
    )
    assert ev.belief_id is None
    with pytest.raises(ValidationError):
        ev.correct = True


def test_attempt_result_has_no_count_fields():
    assert set(AttemptResult.model_fields) == {"score", "passed"}
