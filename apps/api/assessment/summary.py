"""Plain, evidence-based wording of results (PRD 2.1, 2.6). Never a verdict about the student, never the AI."""

from __future__ import annotations

from typing import Any

from learner_model.schemas import ConceptStatus

CARRIED = "It comes along with you and returns as a short refresher when a later topic needs it."


def diagnostic_summary(answered: list[ConceptStatus], not_known: list[tuple[Any, str]]) -> dict[str, Any]:
    text = (f"This is a first guess from {len(answered)} answer{'s' if len(answered) != 1 else ''}, "
            "not a grade. It will change as you study and answer more.") if answered else (
        "You skipped every question, so there is no first guess yet.")
    return {
        "text": text, "provisional": True,
        "concepts": [{"concept_id": str(s.concept_id), "name": s.name, "state": s.state.value,
                      "mastery": s.mastery, "evidence_note": s.evidence_note} for s in answered],
        "not_known": [{"concept_id": str(cid), "name": name,
                       "text": f"You skipped the question on {name}, so the app does not know yet how you do on it."}
                      for cid, name in not_known],
    }


def concept_line(status: ConceptStatus, passed: bool, answered: int) -> str:
    if passed:
        return f"You passed all {answered} questions on {status.name}."
    line = f"On {status.name} not every question passed. {status.evidence_note}"
    return f"{line} {CARRIED}" if status.carried_forward else line


def topic_test_summary(rows: list[tuple[ConceptStatus, bool, int]]) -> dict[str, Any]:
    concepts = [{"concept_id": str(s.concept_id), "name": s.name, "passed": passed, "state": s.state.value,
                 "carried_forward": s.carried_forward, "evidence_note": s.evidence_note,
                 "text": concept_line(s, passed, n)} for s, passed, n in rows]
    carried = [{"concept_id": c["concept_id"], "name": c["name"], "text": CARRIED}
               for c in concepts if c["carried_forward"]]
    passed_count = sum(c["passed"] for c in concepts)
    text = f"Test finished: {passed_count} of {len(concepts)} topic{'s' if len(concepts) != 1 else ''} passed. "
    text += ("Topics that need more work are carried forward, not hidden. " if carried else "") + "The next topic is open."
    return {"text": text, "concepts": concepts, "carried_forward": carried, "next_topic_open": True}
