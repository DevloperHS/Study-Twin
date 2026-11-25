"""The search itself: Postgres full-text and pgvector cosine similarity, merged by reciprocal rank fusion.

Everything student-owned goes through `scoped()` inside `student_session` (row-level security is the
second lock). Concepts and lesson text are read with an explicit `approved` condition as well. Nothing
here touches answer keys.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import Engine, func, literal_column, or_, select
from sqlalchemy.orm import Session

from content_topic.ids import OVERVIEW_KIND, chapter_uuid
from db.models import Attempt, Concept, LessonBlock, Misconception, Question, SavedNote
from db.scope import scoped
from db.session import student_session
from search.chapters import chapter_titles, resolve_chapter, title_of
from search.fusion import fuse
from search.labels import source_text
from search.schemas import Link, ResultType, SearchResult

PER_LIST = 30  # candidates taken from each ranked list before fusion
MIN_SIMILARITY = 0.5  # cosine similarity below this is "not about the same thing"
SNIPPET = 160
ENGLISH = literal_column("'english'::regconfig")


@dataclass(frozen=True, slots=True)
class Hit:
    type: ResultType
    id: uuid.UUID
    title: str
    snippet: str | None
    source_kind: str  # note, concept, explanation, mistake or belief
    subject: str | None
    chapter: str | None  # slug
    concept_id: uuid.UUID | None
    concept_name: str | None
    when: datetime | None = None
    block_id: uuid.UUID | None = None
    note_id: uuid.UUID | None = None
    question_id: uuid.UUID | None = None


@dataclass(frozen=True, slots=True)
class Scope:
    subject: str | None = None
    chapter: str | None = None  # slug, within `subject`

    def where(self) -> list:
        out = []
        if self.subject:
            out.append(Concept.subject == self.subject)
        if self.chapter:
            out.append(Concept.chapter == self.chapter)
        return out


def _trim(text: str, n: int = SNIPPET) -> str:
    text = " ".join(text.split())
    return text if len(text) <= n else text[: n - 1].rstrip() + "…"


def _tsq(q: str):
    return func.websearch_to_tsquery(ENGLISH, q)


def _matches(vector, tsq):
    return vector.op("@@")(tsq)


# --- the ranked lists ---------------------------------------------------------------------


def _note_hit(r) -> Hit:
    own = r.note_text.strip()
    text = r.selected_text
    return Hit("note", r.id, r.concept_name or _trim(text, 60), _trim(f"{text} {own}".strip()), "note", r.subject, r.chapter, r.concept_id, r.concept_name,
               when=r.created_at, block_id=r.source_block_id, note_id=r.id)


def _notes(session: Session, student_id: uuid.UUID, scope: Scope, where, order) -> list[Hit]:
    stmt = (
        select(SavedNote.id, SavedNote.selected_text, SavedNote.note_text, SavedNote.created_at,
               SavedNote.concept_id, SavedNote.source_block_id, Concept.subject, Concept.chapter,
               Concept.name.label("concept_name"))
        .select_from(SavedNote)
        .outerjoin(Concept, Concept.id == SavedNote.concept_id)
        .where(where, *scope.where())
        .order_by(*order, SavedNote.created_at.desc())
        .limit(PER_LIST)
    )
    return [_note_hit(r) for r in session.execute(scoped(stmt, SavedNote, student_id))]


def _notes_by_keyword(session, student_id, scope, q) -> list[Hit]:
    tsq = _tsq(q)
    return _notes(session, student_id, scope, _matches(SavedNote.search_vector, tsq),
                  [func.ts_rank_cd(SavedNote.search_vector, tsq).desc()])


def _notes_by_meaning(session, student_id, scope, vector: list[float]) -> list[Hit]:
    distance = SavedNote.embedding.cosine_distance(vector)
    return _notes(session, student_id, scope, (SavedNote.embedding.is_not(None)) & (distance <= 1 - MIN_SIMILARITY),
                  [distance])


def _concepts(session: Session, scope: Scope, q: str) -> list[Hit]:
    tsq = _tsq(q)
    name_vector = func.to_tsvector(ENGLISH, Concept.name)
    stmt = (
        select(Concept.id, Concept.name, Concept.subject, Concept.chapter)
        .where(Concept.status == "approved", or_(_matches(name_vector, tsq), Concept.name.icontains(q, autoescape=True)),
               *scope.where())
        .order_by(func.ts_rank_cd(name_vector, tsq).desc(), Concept.name)
        .limit(PER_LIST)
    )
    return [Hit("concept", r.id, r.name, None, "concept", r.subject, r.chapter, r.id, r.name)
            for r in session.execute(stmt)]


def _lessons(session: Session, scope: Scope, q: str) -> list[Hit]:
    tsq = _tsq(q)
    body_vector = func.to_tsvector(ENGLISH, LessonBlock.body)
    stmt = (
        select(LessonBlock.id, LessonBlock.body, LessonBlock.concept_id, Concept.name, Concept.subject, Concept.chapter)
        .join(Concept, Concept.id == LessonBlock.concept_id)
        .where(LessonBlock.status == "approved", Concept.status == "approved", LessonBlock.kind != OVERVIEW_KIND,
               _matches(body_vector, tsq), *scope.where())
        .order_by(func.ts_rank_cd(body_vector, tsq).desc(), LessonBlock.position)
        .limit(PER_LIST)
    )
    return [Hit("explanation", r.id, r.name, _trim(r.body), "explanation", r.subject, r.chapter, r.concept_id, r.name,
                block_id=r.id) for r in session.execute(stmt)]


def _wrong_answers(session: Session, student_id: uuid.UUID, scope: Scope, q: str) -> list[Hit]:
    tsq = _tsq(q)
    stem_vector = func.to_tsvector(ENGLISH, Question.stem)
    stmt = (
        select(Attempt.id, Attempt.created_at, Question.id.label("question_id"), Question.stem, Concept.id.label("cid"),
               Concept.name, Concept.subject, Concept.chapter)
        .join(Question, Question.id == Attempt.question_id)
        .join(Concept, Concept.id == Question.concept_id)
        .where(Attempt.is_correct.is_(False), Question.status == "approved", Concept.status == "approved",
               _matches(stem_vector, tsq), *scope.where())
        .order_by(func.ts_rank_cd(stem_vector, tsq).desc(), Attempt.created_at.desc())
        .limit(PER_LIST * 3)
    )
    seen: set[uuid.UUID] = set()
    hits = []
    for r in session.execute(scoped(stmt, Attempt, student_id)):
        if r.question_id not in seen:  # a question missed three times is one result
            seen.add(r.question_id)
            hits.append(Hit("mistake", r.id, _trim(r.stem, 120), None, "mistake", r.subject, r.chapter, r.cid, r.name,
                            when=r.created_at, question_id=r.question_id))
    return hits[:PER_LIST]


def _beliefs(session: Session, student_id: uuid.UUID, scope: Scope, q: str) -> list[Hit]:
    tsq = _tsq(q)
    text_vector = func.to_tsvector(ENGLISH, Misconception.belief + " " + Misconception.hypothesis)
    stmt = (
        select(Misconception.id, Misconception.belief, Misconception.hypothesis, Misconception.updated_at,
               Concept.id.label("cid"), Concept.name, Concept.subject, Concept.chapter)
        .join(Concept, Concept.id == Misconception.concept_id)
        .where(Concept.status == "approved", _matches(text_vector, tsq), *scope.where())
        .order_by(func.ts_rank_cd(text_vector, tsq).desc(), Misconception.updated_at.desc())
        .limit(PER_LIST)
    )
    return [Hit("mistake", r.id, _trim(r.belief, 120), _trim(r.hypothesis), "belief", r.subject, r.chapter, r.cid,
                r.name, when=r.updated_at)
            for r in session.execute(scoped(stmt, Misconception, student_id))]


# --- public ---------------------------------------------------------------------------------


def has_embedded_notes(engine: Engine, student_id: uuid.UUID) -> bool:
    with student_session(engine, student_id) as session:
        stmt = scoped(select(SavedNote.id).where(SavedNote.embedding.is_not(None)).limit(1), SavedNote, student_id)
        return session.scalar(stmt) is not None


def searches_notes(type_: ResultType | None) -> bool:
    return type_ in (None, "note")


def search(
    engine: Engine,
    student_id: uuid.UUID,
    q: str,
    *,
    subject: str | None = None,
    chapter_id: uuid.UUID | None = None,
    type_: ResultType | None = None,
    limit: int = 20,
    query_vector: list[float] | None = None,
    now: datetime | None = None,
) -> list[SearchResult]:
    now = now or datetime.now(UTC)
    with student_session(engine, student_id) as session:
        scope = Scope(subject=subject)
        if chapter_id:
            chapter = resolve_chapter(session, chapter_id)
            if chapter is None or (subject and subject != chapter.subject):
                return []
            scope = Scope(subject=chapter.subject, chapter=chapter.slug)

        rankings: list[list[Hit]] = []
        if searches_notes(type_):
            rankings.append(_notes_by_keyword(session, student_id, scope, q))
            if query_vector is not None:
                rankings.append(_notes_by_meaning(session, student_id, scope, query_vector))
        if type_ in (None, "concept"):
            rankings.append(_concepts(session, scope, q))
        if type_ in (None, "explanation"):
            rankings.append(_lessons(session, scope, q))
        if type_ in (None, "mistake"):
            rankings.append(_wrong_answers(session, student_id, scope, q))
            rankings.append(_beliefs(session, student_id, scope, q))

        by_key = {(h.type, h.id): h for ranking in rankings for h in ranking}
        fused = fuse([[(h.type, h.id) for h in ranking] for ranking in rankings])[:limit]
        subjects = {by_key[k].subject for k, _ in fused if by_key[k].subject}
        titles = chapter_titles(session, subjects)
    return [_result(by_key[key], score, titles, now) for key, score in fused]


def _result(hit: Hit, score: float, titles: dict, now: datetime) -> SearchResult:
    chapter = title_of(titles, hit.subject, hit.chapter)
    chapter_id = chapter_uuid(hit.subject, hit.chapter) if hit.subject and hit.chapter else None
    return SearchResult(
        type=hit.type, id=hit.id, title=hit.title, snippet=hit.snippet, score=round(score, 6),
        source=source_text(hit.source_kind, chapter=chapter, concept=hit.concept_name, when=hit.when, now=now),
        link=Link(concept_id=hit.concept_id, chapter_id=chapter_id, block_id=hit.block_id, note_id=hit.note_id,
                  question_id=hit.question_id),
    )
