"""Root-cause walk (PRD 2.6): find which prerequisite a student's repeated failure may come from.

`core.find_root_cause` makes every decision (max 3 levels, deepest failing prerequisite, cycles and
unknown nodes). This module keeps the walk's state so it resumes after a restart, and reads the
prerequisite graph from the database. The assessment component serves the short questions for the
`pending` concepts and reports each result with `submit_walk_result`.

A finished walk is replaced by a fresh one after two new wrong attempts on the concept.
State lives in `students.preferences["root_cause_walks"][concept_id]`:
    {"walk_id", "concept_id", "results": {prerequisite_id: failed}, "choice", "started_at"}
`results` is the only input; everything else is recomputed from it and the graph on every call.
"""

import copy
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from common.errors import ApiError
from core.root_cause import MAX_DEPTH, find_root_cause
from core.schemas import RootCauseResult
from db.content import list_prerequisite_ids
from db.models import Attempt, Concept, Question, Student
from db.scope import scoped
from misconception import store
from misconception.schemas import ConceptRef, WalkView

KEY = "root_cause_walks"
FAILS_NEEDED = 2
CHOICES = ("fix_root_now", "carry_on")


def concept_exists(session: Session, concept_id: uuid.UUID) -> bool:
    """Approved concepts only: the database shows the app role nothing else."""
    return session.scalar(select(Concept.id).where(Concept.id == concept_id)) is not None


def failed_twice(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID) -> bool:
    """Two wrong attempts on questions of this concept: the point where the walk starts."""
    stmt = (select(func.count()).select_from(Attempt).join(Question, Question.id == Attempt.question_id)
            .where(Question.concept_id == concept_id, Attempt.is_correct.is_(False)))
    return (session.scalar(scoped(stmt, Attempt, student_id)) or 0) >= FAILS_NEEDED


def wrong_since(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID, since: datetime) -> int:
    """Wrong attempts on questions of this concept made after `since`."""
    stmt = (select(func.count()).select_from(Attempt).join(Question, Question.id == Attempt.question_id)
            .where(Question.concept_id == concept_id, Attempt.is_correct.is_(False), Attempt.created_at > since))
    return session.scalar(scoped(stmt, Attempt, student_id)) or 0


def _graph(session: Session, concept_id: uuid.UUID) -> dict[str, list[str]]:
    """Approved prerequisites for the levels the walk can reach. Missing edges simply end a branch."""
    graph: dict[str, list[str]] = {}
    frontier = [concept_id]
    for _ in range(MAX_DEPTH):
        nxt: list[uuid.UUID] = []
        for node in frontier:
            if str(node) in graph:
                continue
            prereqs = list_prerequisite_ids(session, node)
            graph[str(node)] = [str(p) for p in prereqs]
            nxt.extend(prereqs)
        frontier = nxt
    return graph


def _student(session: Session, student_id: uuid.UUID, lock: bool) -> Student:
    stmt = select(Student).where(Student.id == student_id)
    return session.scalars(scoped(stmt.with_for_update() if lock else stmt, Student, student_id)).one()


def _walks(student: Student) -> dict[str, Any]:
    """A private copy: mutating the loaded JSON in place would hide the change from the unit of work."""
    return copy.deepcopy((student.preferences or {}).get(KEY, {}))


def _save(student: Student, walks: dict[str, Any]) -> None:
    student.preferences = {**(student.preferences or {}), KEY: walks}


def _result(session: Session, state: dict[str, Any]) -> RootCauseResult:
    return find_root_cause(state["concept_id"], _graph(session, uuid.UUID(state["concept_id"])), state["results"])


def _message(name: str, result: RootCauseResult, root_name: str | None) -> str:
    if root_name:
        return (f"Your errors in {name} may come from {root_name}. This is a likely cause based on "
                f"{len(result.checked)} short checks, not a certainty.")
    if result.complete:
        return f"The short checks did not find a gap in the prerequisites of {name}."
    return f"Checking the prerequisites of {name}: {len(result.pending)} short check(s) still to do."


def _view(session: Session, state: dict[str, Any]) -> WalkView:
    result = _result(session, state)
    wanted = {state["concept_id"], *result.chain, *result.checked, *result.pending}
    stmt = select(Concept.id, Concept.name).where(Concept.id.in_([uuid.UUID(w) for w in wanted]))
    names = dict(session.execute(stmt).all())

    def ref(cid: str) -> ConceptRef:
        return ConceptRef(concept_id=uuid.UUID(cid), name=names.get(uuid.UUID(cid), ""))

    root = ref(result.root) if result.root else None
    name = names.get(uuid.UUID(state["concept_id"]), "")
    return WalkView(
        walk_id=state["walk_id"], concept_id=state["concept_id"], concept_name=name, complete=result.complete,
        root=root, chain=[ref(c) for c in result.chain], checked=[ref(c) for c in result.checked],
        pending=[ref(c) for c in result.pending], depth=result.depth, choice=state["choice"],
        message=_message(name, result, root.name if root and result.complete else None),
    )


def get_walk(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID) -> WalkView | None:
    state = (_student(session, student_id, lock=False).preferences or {}).get(KEY, {}).get(str(concept_id))
    return _view(session, state) if state else None


def start_root_cause_walk(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID, *,
                          now: datetime | None = None) -> WalkView:
    """Start the walk for a concept the student failed twice, or resume the one already stored.

    A finished walk is a diagnosis of the evidence at that time. When the student fails the concept twice
    again after it started, the old result is stale, so a fresh walk replaces it. An unfinished walk is
    always resumed, so no check result is thrown away."""
    student = _student(session, student_id, lock=True)
    walks = _walks(student)
    old = walks.get(str(concept_id))
    if old is not None and _result(session, old).complete and wrong_since(
            session, student_id, concept_id, datetime.fromisoformat(old["started_at"])) >= FAILS_NEEDED:
        del walks[str(concept_id)]
    if str(concept_id) not in walks:
        if not concept_exists(session, concept_id):
            raise ApiError(404, "concept_not_found", "That concept does not exist.")
        walks[str(concept_id)] = {
            "walk_id": str(uuid.uuid4()), "concept_id": str(concept_id), "results": {}, "choice": None,
            "started_at": (now or store.now_utc()).isoformat(),
        }
        _save(student, walks)
        session.flush()
    return _view(session, walks[str(concept_id)])


def _find(walks: dict[str, Any], walk_id: uuid.UUID) -> dict[str, Any]:
    state = next((w for w in walks.values() if w["walk_id"] == str(walk_id)), None)
    if state is None:
        raise ApiError(404, "walk_not_found", "That check is not part of your diagnosis.")
    return state


def submit_walk_result(session: Session, student_id: uuid.UUID, walk_id: uuid.UUID, concept_id: uuid.UUID,
                       passed: bool) -> WalkView:
    """The outcome of the short check on one prerequisite. Returns the walk so far."""
    student = _student(session, student_id, lock=True)
    walks = _walks(student)
    state = _find(walks, walk_id)
    key = str(concept_id)
    if key in state["results"]:
        raise ApiError(409, "already_checked", "That prerequisite already has a result in this walk.")
    if key not in _result(session, state).pending:
        raise ApiError(409, "not_waiting", "That prerequisite is not waiting for a check.")
    state["results"] = {**state["results"], key: not passed}
    _save(student, walks)
    session.flush()
    return _view(session, state)


def choose_root_cause_action(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID,
                             choice: str) -> WalkView:
    """The student chooses to fix the likely root now or carry on. Stored; they may change their mind."""
    if choice not in CHOICES:
        raise ApiError(422, "invalid_choice", "Choose to fix the root now or carry on.")
    student = _student(session, student_id, lock=True)
    walks = _walks(student)
    state = walks.get(str(concept_id))
    if state is None:
        raise ApiError(404, "walk_not_found", "There is no root-cause check for that concept yet.")
    result = _result(session, state)
    if not result.complete:
        raise ApiError(409, "walk_not_complete", "The prerequisite checks are not finished yet.")
    if result.root is None:
        raise ApiError(409, "no_root_found", "The checks found no prerequisite gap, so there is nothing to choose.")
    state["choice"] = choice
    _save(student, walks)
    session.flush()
    return _view(session, state)
