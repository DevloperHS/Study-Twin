"""The Chain Rule loop at database level (PRD 4.10): weak in Differentiation, carried forward, refreshed."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from db.models import RevisionPlan

WHEN = datetime.now(UTC)


def test_chain_rule_weakness_is_saved_carried_forward_and_refreshed_with_the_right_reason(
        student, world, owner_engine):
    sid = student.id
    differentiation = "Differentiation " + world.chapter()
    chain = world.concept("Chain Rule", differentiation)
    power = world.concept("Power Rule", differentiation)
    application = world.concept("Application of Derivatives", "Applications " + world.chapter(),
                                prereqs=[chain, power])
    world.block(chain, "worked_example", "Differentiate sin(3x): outer cos, inner 3.")

    # The student moved on after the diagnostic: 3 wrong of 4 on the Chain Rule, Power Rule fine.
    world.attempts(sid, chain, [False, False, True, False], WHEN - timedelta(days=6, hours=4))
    world.mastery(sid, chain, "shaky", mastery=0.25, evidence=4, last_practised_at=WHEN - timedelta(days=6))
    world.attempts(sid, power, [True, True, True], WHEN - timedelta(hours=5))
    world.mastery(sid, power, "understood", mastery=0.9, evidence=3, c_passed=True,
                  last_practised_at=WHEN - timedelta(hours=2))

    # 1. The weakness was saved and carried forward into today's list, with its evidence.
    (due,) = student.get("/revision/due").json()["items"]
    assert due["concept_id"] == str(chain)
    with owner_engine.connect() as conn:
        plan = conn.execute(select(RevisionPlan).where(RevisionPlan.student_id == sid)).one()
    assert plan.concept_id == chain and plan.status == "pending" and plan.reason == due["reason"]

    # 2. Opening Application of Derivatives adds a refresher for the Chain Rule only.
    session_id = world.session(sid)
    r = student.get(f"/revision/refreshers?concept_id={application}&session_id={session_id}")
    (refresher,) = r.json()["refreshers"]
    assert refresher["concept_id"] == str(chain)
    assert refresher["kind"] == "worked_example"
    assert refresher["reason"] == f"Chain Rule was shaky in {differentiation} (3 wrong of 4). You need it here."
    (shown,) = world.events(sid, "refresher_shown")
    assert shown["concept_id"] == chain and shown["session_id"] == session_id

    # 3. "Why this?" gives the same evidence.
    why = student.get(f"/revision/why/{chain}").json()
    assert (why["evidence"]["wrong"], why["evidence"]["total"], why["evidence"]["chapter"]) == (
        3, 4, differentiation)
    assert why["reason"].startswith(f"Chain Rule was shaky in {differentiation} (3 wrong of 4).")

    # 4. Revising it correctly pushes the next review out.
    done = student.post("/revision/review", {"concept_id": str(chain), "correct": True, "confidence": "certain"})
    assert done.status_code == 200 and student.get("/revision/due").json() == {"items": []}
    assert uuid.UUID(done.json()["concept_id"]) == chain
