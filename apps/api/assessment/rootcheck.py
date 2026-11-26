"""Root-cause checks (PRD 2.6, US-11): glue around `misconception.walk`.

The walk decides which prerequisites need a test, how deep to go (3 levels) and what the likely root is.
This module serves one short question per pending prerequisite and reports each result back.
A prerequisite that has no approved question cannot be tested: it is recorded as "no gap found" because a
failure is never claimed without evidence.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.orm import Session

from assessment import planning, store
from common.errors import ApiError
from misconception import walk
from misconception.schemas import WalkView


def _ref(c) -> dict[str, str]:
    return {"concept_id": str(c.concept_id), "name": c.name}


def _summary(view: WalkView) -> dict[str, Any]:
    return {"text": view.message, "complete": view.complete, "root": _ref(view.root) if view.root else None,
            "chain": [_ref(c) for c in view.chain]}


def start(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID) -> tuple[uuid.UUID, bool]:
    """The run for a concept the student failed twice. Returns it and whether it was just created."""
    prior = store.find_latest(session, student_id, "root_check", concept_id)
    if prior:
        return prior.id, False
    if walk.get_walk(session, student_id, concept_id) is None:
        if not walk.concept_exists(session, concept_id):
            raise ApiError(404, "concept_not_found", "That concept does not exist.")
        if not walk.failed_twice(session, student_id, concept_id):
            raise ApiError(409, "not_failed_twice", "The prerequisite check starts after two wrong tries.")
        walk.start_root_cause_walk(session, student_id, concept_id)
    run_id = store.create_run(session, student_id, "root_check", None, [concept_id], [])
    advance(session, student_id, run_id, concept_id)
    return run_id, True


def advance(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, concept_id: uuid.UUID) -> None:
    """Serve the next level of prerequisites, or finish the run when the walk is complete."""
    while True:
        view = walk.get_walk(session, student_id, concept_id)
        assert view is not None  # the walk is created before the run
        if any(i.status == "pending" for i in store.items(session, student_id, run_id)):
            return
        if view.complete:
            store.finish_run(session, student_id, run_id, _summary(view))
            return
        specs = []
        for ref in view.pending:
            spec = planning.root_check_spec(session, ref.concept_id)
            if spec:
                specs.append(spec)
            else:  # nothing to test it with: no gap is claimed
                walk.submit_walk_result(session, student_id, view.walk_id, ref.concept_id, True)
        if specs:
            store.add_items(session, student_id, run_id, specs)
            return


def report(session: Session, student_id: uuid.UUID, run: store.Run, prerequisite_id: uuid.UUID,
           passed: bool) -> None:
    """One short check is done (or could not be served): tell the walk, then serve what comes next."""
    target = uuid.UUID(run.concept_ids[0])
    view = walk.get_walk(session, student_id, target)
    assert view is not None
    walk.submit_walk_result(session, student_id, view.walk_id, prerequisite_id, passed)
    advance(session, student_id, run.id, target)
