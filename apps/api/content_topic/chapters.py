"""Chapters as students may see them. A chapter has no table: its overview is a lesson block of kind
`chapter_overview` on the chapter's first concept (see docs/specs/content_topic.md section 5)."""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from content_topic.ids import OVERVIEW_KIND
from db.models import Concept, LessonBlock


@dataclass(frozen=True, slots=True)
class ChapterInfo:
    id: uuid.UUID
    subject: str
    slug: str
    title: str
    covers: str
    why_it_matters: str
    leads_to: str


def _info(body: str) -> ChapterInfo:
    d = json.loads(body)
    return ChapterInfo(uuid.UUID(d["chapter_id"]), d["subject"], d["chapter"], d["title"], d["covers"],
                       d["why_it_matters"], d["leads_to"])


def _approved_overviews(session: Session, *conditions) -> list[ChapterInfo]:
    """Newest approved overview of each chapter whose anchor concept is approved too."""
    stmt = (
        select(LessonBlock)
        .join(Concept, Concept.id == LessonBlock.concept_id)
        .where(LessonBlock.kind == OVERVIEW_KIND, LessonBlock.status == "approved", Concept.status == "approved",
               *conditions)
        .order_by(LessonBlock.version)
    )
    newest = {b.concept_id: b for b in session.scalars(stmt)}  # later versions overwrite earlier ones
    return sorted((_info(b.body) for b in newest.values()), key=lambda c: c.title)


def list_chapters(session: Session, subject: str) -> list[ChapterInfo]:
    return _approved_overviews(session, Concept.subject == subject)


def get_chapter(session: Session, chapter_id: uuid.UUID) -> ChapterInfo | None:
    found = _approved_overviews(session, LessonBlock.body.contains(str(chapter_id)))
    return next((c for c in found if c.id == chapter_id), None)
