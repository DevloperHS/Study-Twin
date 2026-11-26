"""Records three wrong topic-test answers, 30 days ago (so the concept is due for revision), for a student and a concept, through the real learner_model service.

The assessment component (topic test screen) does not exist yet, so this stands in for it in the web tests: the
learner model, revision and chapter routes then answer from real stored attempts. Run from apps/api:

    uv run --frozen python ../../tests/e2e/harness/seed_attempts.py <auth user id> <concept name>
"""

import json
import os
import sys
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

sys.path.insert(0, os.getcwd())

from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402

from db import config as dbconfig  # noqa: E402
from db.session import ensure_student, student_session  # noqa: E402
from learner_model.schemas import AttemptIn  # noqa: E402
from learner_model.service import apply_topic_test  # noqa: E402

STATE = Path(__file__).resolve().parents[1] / ".state" / "db.json"


def main(auth_user_id: str, concept_name: str) -> None:
    info = json.loads(STATE.read_text())
    owner = create_engine(make_url(info["admin_url"]).set(database=info["database"]))
    app = create_engine(dbconfig.app_url(owner.url))
    with owner.connect() as conn:
        rows = conn.execute(
            text("SELECT q.id, q.purpose, q.concept_id FROM questions q JOIN concepts c ON c.id = q.concept_id "
                 "WHERE c.name = :n AND q.status = 'approved'"),
            {"n": concept_name},
        ).all()
    concept_id = rows[0].concept_id
    student_id = ensure_student(app, auth_user_id)
    results = [
        AttemptIn(attempt_id=uuid.uuid4(), question_id=r.id, correct=False, score=0.0,
                  response={"selected": ["b"]}, confidence="certain", response_ms=9000,
                  occurred_at=datetime.now(UTC) - timedelta(days=30))
        for r in rows
    ]
    with student_session(app, student_id) as session:
        status = apply_topic_test(session, student_id, concept_id, results)
    print("state:", status.state)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
