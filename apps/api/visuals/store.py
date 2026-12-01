"""Database glue for the visuals routes. Reads only, always inside a `student_session` (row-level security on)."""

from __future__ import annotations

import uuid
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from content_topic.chapters import get_chapter
from content_topic.widgets import StoredInteractive, load_widget_schemas, parse_interactive_body
from db.models import Concept, ConceptEdge, LessonBlock
from learner_model import read
from visuals.plan import BeliefFact, plan
from visuals.schemas import ConceptMapOut, MapNode, PlanOut


def load_block(session: Session, block_id: uuid.UUID) -> tuple[LessonBlock, StoredInteractive] | None:
    """An approved interactive block of an approved concept, with its parsed body. None otherwise."""
    row = session.scalars(
        select(LessonBlock).join(Concept, Concept.id == LessonBlock.concept_id)
        .where(LessonBlock.id == block_id, LessonBlock.kind == "interactive", LessonBlock.status == "approved",
               Concept.status == "approved")
    ).first()
    return None if row is None else (row, parse_interactive_body(row.body))


def plan_for(session: Session, student_id: uuid.UUID, row: LessonBlock, data: StoredInteractive,
             schema_dir: Path) -> PlanOut:
    """Learner state and wrong beliefs of this student on the block's concept, turned into a plan by `plan()`."""
    detail = read.concept_detail(session, student_id, row.concept_id)
    schemas, _ = load_widget_schemas(schema_dir)
    starts = {**(schemas.get(data.widget, {}).get("start_cases") or {}), **data.belief_starts}  # the block wins  # the block wins
    beliefs = [BeliefFact(b.belief_key, b.status) for b in detail.beliefs]
    p = plan(detail.state.value, detail.evidence_count, min(detail.wrong_count, detail.evidence_count), beliefs, starts)
    return PlanOut(variant=p.variant, start=p.start, pace=p.pace, steps_on=p.steps_on, reason=p.reason)


def _scope(session: Session, chapter_id: str | None, subject: str | None) -> list[Concept] | None:
    """Approved concepts of the chapter (a chapter uuid or a chapter slug) and/or subject. None: unknown chapter."""
    conditions = [Concept.status == "approved"]
    if chapter_id is not None:
        try:
            info = get_chapter(session, uuid.UUID(chapter_id))
        except ValueError:
            conditions.append(Concept.chapter == chapter_id)
        else:
            if info is None:
                return None
            conditions += [Concept.chapter == info.slug, Concept.subject == info.subject]
    if subject is not None:
        conditions.append(Concept.subject == subject)
    found = list(session.scalars(select(Concept).where(*conditions)))
    return found or (None if chapter_id is not None else [])


def concept_map(session: Session, student_id: uuid.UUID, chapter_id: str | None, subject: str | None
                ) -> ConceptMapOut | None:
    """Approved concepts of the scope plus their approved prerequisites, with the student's state on each.
    A concept with no state yet is Not seen. Nothing from the answer keys."""
    own = _scope(session, chapter_id, subject)
    if own is None:
        return None
    pairs = session.execute(
        select(ConceptEdge.prerequisite_id, ConceptEdge.concept_id)
        .where(ConceptEdge.concept_id.in_([c.id for c in own]))
    ).all()
    wanted = {p for p, _ in pairs} - {c.id for c in own}
    outside = list(session.scalars(select(Concept).where(Concept.id.in_(wanted), Concept.status == "approved"))) \
        if wanted else []
    nodes = {c.id: c for c in (*own, *outside)}
    states = {s.concept_id: s for chapter in {c.chapter for c in nodes.values()}
              for s in read.learner_map(session, student_id, chapter)}
    return ConceptMapOut(
        nodes=[MapNode(id=c.id, name=c.name, chapter=c.chapter, state=states[c.id].state.value,
                       carried_forward=states[c.id].carried_forward, evidence_count=states[c.id].evidence_count)
               for c in sorted(nodes.values(), key=lambda c: (c.chapter, c.name, str(c.id)))],
        edges=[{"from": p, "to": c} for p, c in sorted(pairs, key=lambda e: (str(e[0]), str(e[1]))) if p in nodes],
    )
