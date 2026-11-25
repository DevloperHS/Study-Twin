"""The one place that reads and writes the run tables. Every statement is scoped to the student in code;
row-level security is the second lock."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, insert, select, update
from sqlalchemy.orm import Session

from assessment.tables import run_items, runs


@dataclass(frozen=True, slots=True)
class Run:
    id: uuid.UUID
    kind: str
    chapter_id: str | None
    concept_ids: list[str]
    status: str
    summary: dict[str, Any] | None


@dataclass(frozen=True, slots=True)
class Item:
    position: int
    concept_id: uuid.UUID
    question_id: uuid.UUID
    purpose: str
    attempt_id: uuid.UUID
    status: str  # pending | answered | skipped
    selected: list[str] | None
    confidence: str | None
    passed: bool | None
    band: str | None
    note: str | None


@dataclass(frozen=True, slots=True)
class ItemSpec:
    concept_id: uuid.UUID
    question_id: uuid.UUID
    purpose: str


def _run(r) -> Run:
    return Run(r.id, r.kind, r.chapter_id, list(r.concept_ids), r.status, r.summary)


def create_run(session: Session, student_id: uuid.UUID, kind: str, chapter_id: str | None,
               concept_ids: list[uuid.UUID], specs: list[ItemSpec]) -> uuid.UUID:
    run_id = session.execute(
        insert(runs).values(student_id=student_id, kind=kind, chapter_id=chapter_id,
                            concept_ids=[str(c) for c in concept_ids]).returning(runs.c.id)
    ).scalar_one()
    add_items(session, student_id, run_id, specs)
    return run_id


def get_run(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, *, lock: bool = False) -> Run | None:
    stmt = select(runs).where(runs.c.id == run_id, runs.c.student_id == student_id)
    row = session.execute(stmt.with_for_update() if lock else stmt).first()
    return _run(row) if row else None


def find_open(session: Session, student_id: uuid.UUID, kind: str, *, chapter_id: str | None = None,
              concept_ids: list[uuid.UUID] | None = None) -> Run | None:
    """The student's unfinished run of this kind for the same chapter or the same set of concepts."""
    stmt = select(runs).where(runs.c.student_id == student_id, runs.c.kind == kind,
                              runs.c.status == "in_progress").order_by(runs.c.started_at.desc())
    for row in session.execute(stmt):
        same_chapter = chapter_id is not None and row.chapter_id == chapter_id
        same_concepts = concept_ids is not None and sorted(row.concept_ids) == sorted(map(str, concept_ids))
        if same_chapter or same_concepts:
            return _run(row)
    return None


def find_latest(session: Session, student_id: uuid.UUID, kind: str, concept_id: uuid.UUID) -> Run | None:
    """The newest run of this kind for exactly this one concept, finished or not."""
    stmt = (select(runs).where(runs.c.student_id == student_id, runs.c.kind == kind,
                               runs.c.concept_ids == [str(concept_id)]).order_by(runs.c.started_at.desc()).limit(1))
    row = session.execute(stmt).first()
    return _run(row) if row else None


def list_open(session: Session, student_id: uuid.UUID) -> list[Run]:
    stmt = select(runs).where(runs.c.student_id == student_id, runs.c.status == "in_progress")
    return [_run(r) for r in session.execute(stmt.order_by(runs.c.started_at.desc()))]


def items(session: Session, student_id: uuid.UUID, run_id: uuid.UUID) -> list[Item]:
    stmt = (select(run_items).where(run_items.c.run_id == run_id, run_items.c.student_id == student_id)
            .order_by(run_items.c.position))
    return [Item(r.position, r.concept_id, r.question_id, r.purpose, r.attempt_id, r.status, r.selected,
                 r.confidence, r.passed, r.band, r.note) for r in session.execute(stmt)]


def add_items(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, specs: list[ItemSpec]) -> None:
    last = session.execute(
        select(func.coalesce(func.max(run_items.c.position), 0))
        .where(run_items.c.run_id == run_id, run_items.c.student_id == student_id)).scalar_one()
    for offset, spec in enumerate(specs, start=1):
        session.execute(insert(run_items).values(
            run_id=run_id, student_id=student_id, position=last + offset, concept_id=spec.concept_id,
            question_id=spec.question_id, purpose=spec.purpose))


def _change(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, position: int, **values: Any) -> None:
    session.execute(update(run_items).where(
        run_items.c.run_id == run_id, run_items.c.student_id == student_id, run_items.c.position == position,
        run_items.c.status == "pending").values(**values))


def replace_question(session, student_id, run_id, position, question_id: uuid.UUID, note: str) -> None:
    _change(session, student_id, run_id, position, question_id=question_id, note=note)


def skip_item(session, student_id, run_id, position, note: str | None = None) -> None:
    _change(session, student_id, run_id, position, status="skipped", answered_at=datetime.now(UTC),
            **({"note": note} if note else {}))


def mark_answered(session, student_id, run_id, position, *, selected: list[str], confidence: str,
                  passed: bool, band: str) -> None:
    _change(session, student_id, run_id, position, status="answered", selected=selected,
            confidence=confidence, passed=passed, band=band, answered_at=datetime.now(UTC))


def finish_run(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, summary: dict[str, Any]) -> None:
    session.execute(update(runs).where(runs.c.id == run_id, runs.c.student_id == student_id).values(
        status="finished", summary=summary, finished_at=datetime.now(UTC)))
