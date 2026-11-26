"""Loads validated content files into Postgres with the OWNER engine. `python -m content_topic.importer content/`.

Rules (docs/specs/content_topic.md section 4):
- Idempotent: ids are derived from file ids, same content is a no-op.
- An approved row is never edited in place: changed content becomes a new draft version beside it.
- Statuses are copied from the file. Nothing here promotes an item to `approved`.
- A row pulled in the database stays pulled.
"""

from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from content_topic.ids import (
    MAX_VERSION,
    OVERVIEW_KIND,
    block_position,
    block_uuid,
    chapter_uuid,
    concept_uuid,
    ordinal_of,
    question_uuid,
)
from content_topic.loader import ChapterBundle, Issue, load_tree, resolve_root
from content_topic.models import Chapter
from content_topic.models import Question as FileQuestion
from content_topic.status import change_status
from content_topic.validate import validate_bundles
from db import config
from db.models import AnswerKey, Concept, ConceptEdge, LessonBlock, Question
from db.session import create_owner_engine


class ContentInvalid(Exception):
    def __init__(self, issues: list[Issue]):
        super().__init__(f"{len(issues)} content problems")
        self.issues = issues


class ImportConflict(Exception):
    """The files ask for something the import will not do silently."""


@dataclass
class ImportReport:
    created: Counter = field(default_factory=Counter)
    updated: Counter = field(default_factory=Counter)
    new_versions: Counter = field(default_factory=Counter)
    unchanged: Counter = field(default_factory=Counter)

    @property
    def changed(self) -> bool:
        return bool(self.created or self.updated or self.new_versions)

    def summary(self) -> str:
        parts = [f"{name}: {dict(c)}" for name, c in (("created", self.created), ("updated", self.updated),
                 ("new versions", self.new_versions), ("unchanged", self.unchanged))]
        return "\n".join(parts)


@dataclass
class Plan:
    """One decided change. `apply` makes it; nothing is written until it runs."""

    bucket: str  # created | updated | new_versions | unchanged
    apply: Callable[[], None]
    row: Any = None  # the existing row an in-place update touches
    is_insert: bool = False
    moves: bool = False  # an in-place update that changes a lesson block's position


@dataclass(frozen=True)
class Item:
    """Fields every approvable file item shares."""

    id: str
    version: int
    status: str
    approved_by: str | None
    approved_at: datetime | None


def _status_change(row, item: Item) -> tuple[str, str | None, datetime | None] | None:
    """What the file changes about a row whose content already matches. Approved and pulled rows are sticky."""
    if row.status == "pulled":
        return None
    if row.status == "approved":
        return ("pulled", row.approved_by, row.approved_at) if item.status == "pulled" else None
    new = (item.status, item.approved_by, item.approved_at)
    return None if new == (row.status, row.approved_by, row.approved_at) else new


def _set_status(row, change) -> None:
    row.status, row.approved_by, row.approved_at = change


def _plan_versioned(item: Item, existing: dict, make_id, matches, insert, update, repositions=None) -> Plan:
    """Decide what to do with a block or question given the rows already in the database."""
    rows = {v: existing[make_id(item.id, v)] for v in range(1, MAX_VERSION + 1) if make_id(item.id, v) in existing}
    row_v = rows.get(item.version)
    latest = rows[max(rows)] if rows else None
    match = next((r for r in (row_v, latest) if r is not None and matches(r)), None)
    if match is not None:
        # A newer version made by the importer is not what the file describes: its status is not the file's.
        change = _status_change(match, item) if match.version == item.version else None
        if change is None:
            return Plan("unchanged", lambda: None)
        return Plan("updated", lambda: _set_status(match, change), row=match)
    if row_v is None:
        return Plan("created", lambda: insert(item.version, item.status, item.approved_by, item.approved_at),
                    is_insert=True)
    if row_v.status != "approved":
        keep = row_v.status == "pulled"  # content may change, a pull stays
        def apply():
            update(row_v)
            if not keep:
                _set_status(row_v, (item.status, item.approved_by, item.approved_at))
        return Plan("updated", apply, row=row_v, moves=bool(repositions and repositions(row_v)))
    # approved row, changed content: keep it, add the next version as a draft
    return Plan("new_versions", lambda: insert(max(rows) + 1, "draft", None, None), is_insert=True)


# --- concepts ---------------------------------------------------------------------------------


def _concept_fields(chapter: Chapter, c) -> dict:
    return {"subject": chapter.subject, "chapter": chapter.id, "name": c.name, "difficulty": c.difficulty,
            "sources": [s.model_dump(mode="json") for s in c.sources]}


def _import_concepts(session: Session, bundles: list[ChapterBundle], report: ImportReport) -> None:
    ids = [concept_uuid(c.id) for b in bundles for c in b.chapter.concepts]
    existing = {c.id: c for c in session.scalars(select(Concept).where(Concept.id.in_(ids)))}
    for b in bundles:
        for c in b.chapter.concepts:
            fields = _concept_fields(b.chapter, c)
            row = existing.get(concept_uuid(c.id))
            if row is None:
                session.add(Concept(id=concept_uuid(c.id), slug=c.id, status=c.status, approved_by=c.approved_by,
                                    approved_at=c.approved_at, **fields))
                report.created["concept"] += 1
            elif all(getattr(row, k) == v for k, v in fields.items()):
                change = _status_change(row, Item(c.id, 1, c.status, c.approved_by, c.approved_at))
                if change:
                    _set_status(row, change)
                    report.updated["concept"] += 1
                else:
                    report.unchanged["concept"] += 1
            elif row.status == "approved" and c.status == "approved":
                raise ImportConflict(
                    f"concept {c.id} is approved and its details changed. Set its status back to "
                    "checks_passed in the file so a person approves the new text.")
            else:
                for k, v in fields.items():
                    setattr(row, k, v)
                if row.status != "pulled":
                    _set_status(row, (c.status, c.approved_by, c.approved_at))
                report.updated["concept"] += 1
    session.flush()


def _import_edges(session: Session, bundles: list[ChapterBundle]) -> None:
    concept_ids = [concept_uuid(c.id) for b in bundles for c in b.chapter.concepts]
    wanted = {(concept_uuid(c.id), concept_uuid(p)) for b in bundles for c in b.chapter.concepts
              for p in c.prerequisites}
    have = set(session.execute(select(ConceptEdge.concept_id, ConceptEdge.prerequisite_id)
                                .where(ConceptEdge.concept_id.in_(concept_ids))).all())
    for concept_id, prerequisite_id in have - wanted:
        session.execute(delete(ConceptEdge).where(ConceptEdge.concept_id == concept_id,
                                                  ConceptEdge.prerequisite_id == prerequisite_id))
    session.add_all(ConceptEdge(concept_id=a, prerequisite_id=b) for a, b in wanted - have)


# --- lesson blocks ----------------------------------------------------------------------------


@dataclass(frozen=True)
class BlockSpec(Item):
    concept: str = ""
    ordinal: int = 0
    kind: str = "text"
    body: str = ""


def _overview_spec(chapter: Chapter) -> BlockSpec:
    body = json.dumps({"chapter_id": str(chapter_uuid(chapter.subject, chapter.id)), "subject": chapter.subject,
                       "chapter": chapter.id, "title": chapter.title, **chapter.overview.model_dump()},
                      sort_keys=True)
    return BlockSpec(f"overview.{chapter.subject}.{chapter.id}", chapter.version, chapter.status,
                     chapter.approved_by, chapter.approved_at, chapter.concepts[0].id, 0, OVERVIEW_KIND, body)


def _block_body(blk) -> str:
    """What lesson_blocks.body holds: text as is; a diagram or an interactive block as JSON (docs/specs/visuals.md)."""
    if blk.kind == "diagram":
        return json.dumps({"ref": blk.diagram_ref, "caption": blk.body})
    if blk.kind == "interactive":
        return json.dumps({"widget": blk.widget, "params": blk.params, "caption": blk.caption,
                           "description": blk.description, "fallback": blk.fallback.model_dump(),
                           "belief_starts": blk.belief_starts}, sort_keys=True)
    return blk.body


def _block_specs(b: ChapterBundle) -> list[BlockSpec]:
    specs = [_overview_spec(b.chapter)]
    ordinals: Counter = Counter()
    for blk in b.lessons.blocks:
        ordinals[blk.concept] += 1
        body = _block_body(blk)
        specs.append(BlockSpec(blk.id, blk.version, blk.status, blk.approved_by, blk.approved_at, blk.concept,
                               ordinals[blk.concept], blk.kind, body))
    return specs


def _import_blocks(session: Session, bundles: list[ChapterBundle], report: ImportReport) -> None:
    ids = [concept_uuid(c.id) for b in bundles for c in b.chapter.concepts]
    existing = {r.id: r for r in session.scalars(select(LessonBlock).where(LessonBlock.concept_id.in_(ids)))}
    plans: list[Plan] = []
    for b in bundles:
        for spec in _block_specs(b):
            def fields(version, s=spec):
                return {"concept_id": concept_uuid(s.concept), "position": block_position(s.ordinal, version),
                        "kind": s.kind, "body": s.body}

            def insert(version, status, by, at, s=spec, fields=fields):
                session.add(LessonBlock(id=block_uuid(s.id, version), version=version, status=status,
                                        approved_by=by, approved_at=at, **fields(version)))

            def update(row, s=spec, fields=fields):
                for k, v in fields(row.version).items():
                    setattr(row, k, v)

            def matches(row, fields=fields):
                return all(getattr(row, k) == v for k, v in fields(row.version).items())

            plan = _plan_versioned(spec, existing, block_uuid, matches, insert, update,
                                   repositions=lambda row, fields=fields: row.position != fields(row.version)["position"])
            report_kind = "lesson block" if spec.ordinal else "chapter overview"
            getattr(report, plan.bucket)[report_kind] += 1
            plans.append(plan)
    # Positions are unique per concept: park the rows that move, change them, then add the new ones.
    for i, plan in enumerate((p for p in plans if p.moves), start=1):
        plan.row.position = -i
    session.flush()
    for plan in (p for p in plans if not p.is_insert):
        plan.apply()
    session.flush()
    for plan in (p for p in plans if p.is_insert):
        plan.apply()
    session.flush()


# --- questions and answer keys ----------------------------------------------------------------


def _question_fields(q: FileQuestion) -> dict:
    return {"concept_id": concept_uuid(q.concept), "purpose": q.purpose, "kind": "mcq" if q.purpose == "A" else "msq",
            "stem": f"{q.scenario}\n\n{q.prompt}", "options": [{"id": o.id, "text": o.text} for o in q.options]}


def _key_fields(key) -> dict:
    return {"correct_option_ids": list(key.correct), "option_beliefs": dict(key.option_beliefs),
            "numeric_key": key.numeric_key.model_dump() if key.numeric_key else None,
            "explanation": key.explanation}


def _import_questions(session: Session, bundles: list[ChapterBundle], report: ImportReport) -> None:
    ids = [concept_uuid(c.id) for b in bundles for c in b.chapter.concepts]
    existing = {r.id: r for r in session.scalars(select(Question).where(Question.concept_id.in_(ids)))}
    keys = {k.question_id: k for k in session.scalars(select(AnswerKey).where(AnswerKey.question_id.in_(existing)))}
    for b in bundles:
        key_of = {k.question: k for k in b.keys.keys}
        for q in b.questions.questions:
            fields, kfields = _question_fields(q), _key_fields(key_of[q.id])

            def matches(row, fields=fields, kfields=kfields):
                key = keys.get(row.id)
                return (all(getattr(row, k) == v for k, v in fields.items()) and key is not None
                        and all(getattr(key, k) == v for k, v in kfields.items()))

            def insert(version, status, by, at, q=q, fields=fields, kfields=kfields):
                qid = question_uuid(q.id, version)
                session.add(Question(id=qid, version=version, status=status, approved_by=by, approved_at=at,
                                     **fields))
                session.flush()
                session.add(AnswerKey(question_id=qid, **kfields))

            def update(row, fields=fields, kfields=kfields):
                for k, v in fields.items():
                    setattr(row, k, v)
                key = keys.get(row.id)
                if key is None:
                    session.add(AnswerKey(question_id=row.id, **kfields))
                else:
                    for k, v in kfields.items():
                        setattr(key, k, v)

            plan = _plan_versioned(Item(q.id, q.version, q.status, q.approved_by, q.approved_at), existing,
                                   question_uuid, matches, insert, update)
            getattr(report, plan.bucket)["question"] += 1
            plan.apply()
    session.flush()


def _pull_superseded(session: Session, bundles: list[ChapterBundle]) -> None:
    """When a newer version of a block or question is approved, pull the older approved ones."""
    ids = [concept_uuid(c.id) for b in bundles for c in b.chapter.concepts]
    for item_type, model, slot in (
        ("lesson_block", LessonBlock, lambda r: (r.concept_id, ordinal_of(r.position))),
        ("question", Question, lambda r: (r.concept_id, r.purpose)),
    ):
        groups = defaultdict(list)
        for row in session.scalars(select(model).where(model.concept_id.in_(ids), model.status == "approved")):
            groups[slot(row)].append(row)
        for rows in groups.values():
            newest = max(r.version for r in rows)
            for row in (r for r in rows if r.version != newest):
                change_status(session, item_type, row, "pulled", "importer")


# --- entry points -----------------------------------------------------------------------------


def import_bundles(session: Session, bundles: list[ChapterBundle]) -> ImportReport:
    report = ImportReport()
    _import_concepts(session, bundles, report)
    _import_edges(session, bundles)
    _import_blocks(session, bundles, report)
    _import_questions(session, bundles, report)
    _pull_superseded(session, bundles)
    return report


def import_tree(engine, root, widget_dir=None) -> ImportReport:
    """Validate everything under `root`, then load it in one transaction. Needs the owner engine.
    `widget_dir`: where widget params schemas live (default: content/schema/widgets)."""
    bundles, issues = load_tree(resolve_root(root))
    issues += validate_bundles(bundles, widget_dir)
    if issues:
        raise ContentInvalid(issues)
    with Session(engine) as session, session.begin():
        if session.execute(text("SELECT current_user")).scalar() == config.APP_ROLE:
            raise PermissionError("The content importer needs the owner database role, not the app role.")
        return import_bundles(session, bundles)


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 1:
        print("usage: python -m content_topic.importer <content folder>")
        return 2
    engine = create_owner_engine()
    try:
        report = import_tree(engine, args[0])
    except ContentInvalid as e:
        print("\n".join(str(i) for i in e.issues))
        print(f"{len(e.issues)} problems, nothing imported")
        return 1
    except ImportConflict as e:
        print(f"conflict: {e}")
        return 1
    print(report.summary())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
