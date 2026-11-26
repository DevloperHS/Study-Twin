"""Read API for students: approved content only, never an answer key or a wrong-belief link.

Mount with `app.include_router(router)`. Every route needs a signed-in student (`current_student_id`);
the coordinator adds the consent dependency when it mounts the router. Responses are typed, so a field not
declared here cannot reach a client.
"""

from __future__ import annotations

import json
import re
import uuid
from collections.abc import Iterator

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from common.auth import current_student_id, get_engine
from common.errors import ApiError
from content_topic.chapters import ChapterInfo, get_chapter, list_chapters
from content_topic.ids import chapter_uuid, ordinal_of
from content_topic.widgets import parse_interactive_body
from db.models import Concept, ConceptEdge, LessonBlock
from db.session import system_session

FORMULA_IN_TEXT = re.compile(r"\$([^$]+)\$")
LESSON_KINDS = ("text", "formula", "diagram", "interactive")


class Reviewed(BaseModel):
    reviewed_by_person: bool = True  # PRD 2.12: the label for approved content


class ChapterItem(BaseModel):
    id: uuid.UUID
    title: str
    concept_count: int


class ChapterList(Reviewed):
    subject: str
    chapters: list[ChapterItem]


class ConceptItem(BaseModel):
    id: uuid.UUID
    name: str
    difficulty: int


class ExternalPrerequisite(BaseModel):
    concept_id: uuid.UUID
    name: str
    chapter_id: uuid.UUID


class LeadsTo(BaseModel):
    chapter_id: uuid.UUID
    title: str


class ChapterOverview(Reviewed):
    id: uuid.UUID
    subject: str
    title: str
    covers: str
    why_it_matters: str
    leads_to_text: str
    concepts: list[ConceptItem]
    prerequisites: list[ExternalPrerequisite]
    leads_to: list[LeadsTo]


class PrerequisiteItem(BaseModel):
    id: uuid.UUID
    name: str


class ConceptDetail(Reviewed):
    id: uuid.UUID
    chapter_id: uuid.UUID
    name: str
    difficulty: int
    sources: list[dict]
    prerequisites: list[PrerequisiteItem]


class FallbackOut(BaseModel):
    steps: list[str]
    image_ref: str | None = None


class InteractiveOut(BaseModel):
    """An interactive widget block (docs/specs/visuals.md). Never carries belief starts or any answer key."""

    widget: str
    params: dict
    caption: str
    description: str
    fallback: FallbackOut


class BlockOut(BaseModel):
    id: uuid.UUID
    position: int
    kind: str
    body: str  # for kind interactive: the caption
    formula_terms: list[str]
    diagram_ref: str | None = None
    interactive: InteractiveOut | None = None  # set only when kind is interactive


class Lesson(Reviewed):
    concept_id: uuid.UUID
    blocks: list[BlockOut]


class GraphConcept(ConceptItem):
    chapter_id: uuid.UUID


class GraphEdge(BaseModel):
    concept_id: uuid.UUID
    prerequisite_id: uuid.UUID


class Graph(Reviewed):
    chapter_id: uuid.UUID
    concepts: list[GraphConcept]
    edges: list[GraphEdge]


def content_session(engine: Engine = Depends(get_engine)) -> Iterator[Session]:
    with system_session(engine) as session:
        yield session


router = APIRouter(prefix="/api/v1", dependencies=[Depends(current_student_id)])


def _not_found(what: str) -> ApiError:
    return ApiError(404, "not_found", f"That {what} was not found.")


def _approved_concepts(session: Session, *conditions) -> list[Concept]:
    return list(session.scalars(select(Concept).where(Concept.status == "approved", *conditions)))


def _chapter_concepts(session: Session, info: ChapterInfo) -> list[Concept]:
    return _approved_concepts(session, Concept.subject == info.subject, Concept.chapter == info.slug)


def _edges(session: Session, concept_ids=None, prerequisite_ids=None) -> list[tuple[Concept, Concept]]:
    """(concept, prerequisite) pairs where both are approved."""
    pre = Concept.__table__.alias("pre")
    stmt = (select(ConceptEdge.concept_id, ConceptEdge.prerequisite_id)
            .join(Concept, Concept.id == ConceptEdge.concept_id)
            .join(pre, pre.c.id == ConceptEdge.prerequisite_id)
            .where(Concept.status == "approved", pre.c.status == "approved"))
    if concept_ids is not None:
        stmt = stmt.where(ConceptEdge.concept_id.in_(concept_ids))
    if prerequisite_ids is not None:
        stmt = stmt.where(ConceptEdge.prerequisite_id.in_(prerequisite_ids))
    pairs = session.execute(stmt).all()
    wanted = {i for pair in pairs for i in pair}
    by_id = {c.id: c for c in _approved_concepts(session, Concept.id.in_(wanted))} if wanted else {}
    return sorted(((by_id[a], by_id[b]) for a, b in pairs), key=lambda cp: (cp[0].name, cp[1].name))


def _teaching_order(concepts: list[Concept], pairs: list[tuple[Concept, Concept]]) -> list[Concept]:
    """Basics first: a concept comes after the prerequisites that are in the same list."""
    inside = {c.id for c in concepts}
    needs: dict[uuid.UUID, list[uuid.UUID]] = {c.id: [] for c in concepts}
    for c, p in pairs:
        if c.id in inside and p.id in inside:
            needs[c.id].append(p.id)
    depth: dict[uuid.UUID, int] = {}

    def level(cid: uuid.UUID) -> int:
        if cid not in depth:
            depth[cid] = 1 + max((level(p) for p in needs[cid]), default=-1)
        return depth[cid]

    return sorted(concepts, key=lambda c: (level(c.id), c.difficulty, c.name))


def _chapter_id(c: Concept) -> uuid.UUID:
    return chapter_uuid(c.subject, c.chapter)


@router.get("/subjects/{subject}/chapters", response_model=ChapterList)
def chapters_of_subject(subject: str, session: Session = Depends(content_session)):
    items = []
    for info in list_chapters(session, subject):
        items.append(ChapterItem(id=info.id, title=info.title, concept_count=len(_chapter_concepts(session, info))))
    return ChapterList(subject=subject, chapters=items)


@router.get("/chapters/{chapter_id}", response_model=ChapterOverview)
def chapter_overview(chapter_id: uuid.UUID, session: Session = Depends(content_session)):
    info = get_chapter(session, chapter_id)
    if info is None:
        raise _not_found("chapter")
    concepts = _chapter_concepts(session, info)
    own = {c.id for c in concepts}
    down = _edges(session, concept_ids=own)
    up = _edges(session, prerequisite_ids=own)
    outside = {p.id: p for _, p in down if p.id not in own}
    leads_to = {_chapter_id(c) for c, _ in up if c.id not in own}
    subjects = {c.subject for c, _ in up} | {info.subject}
    titles = {i.id: i.title for subject in subjects for i in list_chapters(session, subject)}
    return ChapterOverview(
        id=info.id, subject=info.subject, title=info.title, covers=info.covers, why_it_matters=info.why_it_matters,
        leads_to_text=info.leads_to,
        concepts=[ConceptItem(id=c.id, name=c.name, difficulty=c.difficulty)
                  for c in _teaching_order(concepts, down)],
        prerequisites=[ExternalPrerequisite(concept_id=p.id, name=p.name, chapter_id=_chapter_id(p))
                       for p in sorted(outside.values(), key=lambda p: p.name)],
        leads_to=sorted((LeadsTo(chapter_id=cid, title=titles[cid]) for cid in leads_to if cid in titles),
                        key=lambda x: x.title),
    )


@router.get("/concepts/{concept_id}", response_model=ConceptDetail)
def concept_detail(concept_id: uuid.UUID, session: Session = Depends(content_session)):
    found = _approved_concepts(session, Concept.id == concept_id)
    if not found:
        raise _not_found("concept")
    c = found[0]
    prerequisites = sorted((p for _, p in _edges(session, concept_ids=[c.id])), key=lambda p: p.name)
    return ConceptDetail(id=c.id, chapter_id=_chapter_id(c), name=c.name, difficulty=c.difficulty, sources=c.sources,
                         prerequisites=[PrerequisiteItem(id=p.id, name=p.name) for p in prerequisites])


def _block_out(b: LessonBlock) -> BlockOut:
    ref = None
    body = b.body
    terms = FORMULA_IN_TEXT.findall(body) if b.kind == "text" else [body] if b.kind == "formula" else []
    widget = None
    if b.kind == "diagram":
        data = json.loads(body)
        body, ref = data["caption"], data["ref"]
    elif b.kind == "interactive":
        stored = parse_interactive_body(body)
        body = stored.caption
        widget = InteractiveOut(**stored.model_dump(exclude={"belief_starts"}))
    return BlockOut(id=b.id, position=ordinal_of(b.position), kind=b.kind, body=body, formula_terms=terms,
                    diagram_ref=ref, interactive=widget)


@router.get("/concepts/{concept_id}/lesson", response_model=Lesson)
def concept_lesson(concept_id: uuid.UUID, session: Session = Depends(content_session)):
    if not _approved_concepts(session, Concept.id == concept_id):
        raise _not_found("concept")
    rows = session.scalars(select(LessonBlock).where(
        LessonBlock.concept_id == concept_id, LessonBlock.status == "approved", LessonBlock.kind.in_(LESSON_KINDS)
    ).order_by(LessonBlock.position))
    newest = {ordinal_of(b.position): b for b in rows}  # same ordinal: the later position is the newer version
    return Lesson(concept_id=concept_id, blocks=[_block_out(newest[k]) for k in sorted(newest)])


@router.get("/graph/{chapter_id}", response_model=Graph)
def chapter_graph(chapter_id: uuid.UUID, session: Session = Depends(content_session)):
    info = get_chapter(session, chapter_id)
    if info is None:
        raise _not_found("chapter")
    own = _chapter_concepts(session, info)
    pairs = _edges(session, concept_ids=[c.id for c in own])
    nodes = {c.id: c for c in own} | {p.id: p for _, p in pairs}
    return Graph(
        chapter_id=info.id,
        concepts=[GraphConcept(id=c.id, name=c.name, difficulty=c.difficulty, chapter_id=_chapter_id(c))
                  for c in _teaching_order(list(nodes.values()), pairs)],
        edges=[GraphEdge(concept_id=c.id, prerequisite_id=p.id) for c, p in pairs],
    )
