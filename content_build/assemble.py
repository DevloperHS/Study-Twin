"""Checkpoints -> content_topic models -> the four content files.

Everything written is `checks_passed`. Approval is a person's act, so there is no code path here that sets it, and
`assert_not_approved` refuses to let anything with approval fields through.
"""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import NamedTuple

from content_topic.models import (
    AnswerKey,
    AnswerKeys,
    Belief,
    Chapter,
    Concept,
    Lessons,
    LessonBlock,
    NumericKey,
    Option,
    Overview,
    Question,
    Questions,
    Source,
)

from content_build.checks import parse_number
from content_build.drafts import OverviewDraft, QuestionDraft
from content_build.records import ConceptRecord
from content_build.spec import ChapterSpec

STATUS = "checks_passed"
ALLOWED = {"draft", "checks_passed"}


class ApprovalLeak(Exception):
    """An item carried approval. Only a person approves; the pipeline stops rather than write it."""


class ChapterFiles(NamedTuple):
    chapter: Chapter
    lessons: Lessons
    questions: Questions
    keys: AnswerKeys


def _belief_slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")[:40] or "belief"


def _question_and_key(concept_id: str, q: QuestionDraft, beliefs: dict[str, Belief]) -> tuple[Question, AnswerKey]:
    qid = f"{concept_id}.{q.purpose.lower()}"
    option_beliefs: dict[str, str] = {}
    for wb in q.wrong_beliefs:
        name = " ".join(wb.belief_name.split())
        bid = f"{concept_id}.bf-{_belief_slug(name)}"
        beliefs.setdefault(bid, Belief(id=bid, concept=concept_id, name=name,
                                       description=wb.belief_description.strip() or None))
        option_beliefs[wb.option] = bid
    numeric = next((c for c in q.claims if not c.option and c.kind == "value"), None)
    numeric_key = (
        NumericKey(value=parse_number(numeric.claimed), unit=numeric.unit.strip() or None, tolerance=numeric.tolerance)
        if numeric else None)
    question = Question(
        id=qid, concept=concept_id, purpose=q.purpose, scenario=q.scenario, prompt=q.prompt, status=STATUS,
        options=[Option(id=o.id, text=o.text) for o in q.options])
    key = AnswerKey(question=qid, correct=list(q.correct), option_beliefs=option_beliefs,
                    explanation=q.explanation, numeric_key=numeric_key)
    return question, key


def build_files(chapter: ChapterSpec, overview: OverviewDraft, records: dict[str, ConceptRecord],
                written: set[str]) -> ChapterFiles:
    """The four files for `chapter`, holding only the concepts in `written` (those with a finished record)."""
    concepts, blocks, questions, keys = [], [], [], []
    beliefs: dict[str, Belief] = {}
    for spec in chapter.concepts:
        if spec.id not in written:
            continue
        record = records[spec.id]
        concepts.append(Concept(
            id=spec.id, name=spec.name, difficulty=spec.difficulty, status=STATUS,
            sources=[Source(title=s["title"], url=s.get("url"), note=s.get("note")) for s in spec.sources],
            prerequisites=[p for p in spec.prerequisites if p in written]))
        for n, b in enumerate(record.lesson.blocks if record.lesson else [], start=1):
            kind = b.kind if b.kind in ("text", "formula") else "text"
            body = b.body.strip().strip("$").strip() if kind == "formula" else b.body.strip()
            blocks.append(LessonBlock(
                id=f"{spec.id}.b{n:02d}", concept=spec.id, kind=kind, body=body, status=STATUS,
                formula_terms=[t for t in (x.strip() for x in b.formula_terms) if t], concept_tags=[spec.id]))
        for draft in sorted(record.questions, key=lambda d: d.purpose):
            question, key = _question_and_key(spec.id, draft, beliefs)
            questions.append(question)
            keys.append(key)
    files = ChapterFiles(
        Chapter(format_version=1, id=chapter.id, subject=chapter.subject, title=chapter.title, status=STATUS,
                overview=Overview(**overview.model_dump()), concepts=concepts),
        Lessons(format_version=1, chapter=chapter.id, blocks=blocks),
        Questions(format_version=1, chapter=chapter.id, questions=questions),
        AnswerKeys(format_version=1, chapter=chapter.id, beliefs=list(beliefs.values()), keys=keys),
    )
    assert_not_approved(files)
    return files


def assert_not_approved(files: ChapterFiles) -> None:
    items = [files.chapter, *files.chapter.concepts, *files.lessons.blocks, *files.questions.questions]
    for item in items:
        if item.status not in ALLOWED or item.approved_by is not None or item.approved_at is not None:
            raise ApprovalLeak(f"{getattr(item, 'id', 'item')} has status {item.status!r} or an approver")


def _write(path: Path, model) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(model.model_dump_json(indent=2, exclude_none=False) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def write_chapters(root: Path, chapters: list[ChapterSpec], overviews: dict[str, OverviewDraft],
                   records: dict[str, ConceptRecord]) -> list[Path]:
    """Write every chapter that has its overview and at least one finished concept. Returns the files written."""
    written_ids = {cid for cid, r in records.items() if r.state == "done"}
    paths: list[Path] = []
    for chapter in chapters:
        own = {c.id for c in chapter.concepts} & written_ids
        if not own or chapter.id not in overviews:
            continue
        files = build_files(chapter, overviews[chapter.id], records, written_ids)
        folder = Path(root) / chapter.subject / chapter.id
        folder.mkdir(parents=True, exist_ok=True)
        for name, model in zip(("chapter", "lessons", "questions", "answer_keys"), files, strict=True):
            _write(folder / f"{name}.json", model)
            paths.append(folder / f"{name}.json")
    return paths
