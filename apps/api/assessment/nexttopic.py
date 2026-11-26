"""The topic that follows a finished topic test, in the order the content component already gives students.

Next in the chapter's teaching order; after the last topic, the first topic of the first chapter it leads to.
The order comes from the chapter overview the web reads (`chapter_overview`), so it cannot drift from what a
student sees on the chapter screen.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from assessment.schemas import ConceptLink
from common.errors import ApiError
from content_topic.ids import chapter_uuid
from content_topic.router import chapter_overview
from db.models import Concept


def _overview(session: Session, chapter_id: uuid.UUID):
    try:
        return chapter_overview(chapter_id, session)
    except ApiError:  # a chapter without an approved overview has no order to follow
        return None


def next_topic(session: Session, concept_id: uuid.UUID) -> ConceptLink | None:
    concept = session.get(Concept, concept_id)
    if concept is None:
        return None
    chapter = _overview(session, chapter_uuid(concept.subject, concept.chapter))
    if chapter is None:
        return None
    ids = [c.id for c in chapter.concepts]
    at = ids.index(concept_id) if concept_id in ids else -1
    if at >= 0 and at + 1 < len(chapter.concepts):
        following = chapter.concepts[at + 1]
        return ConceptLink(concept_id=following.id, name=following.name)
    if at < 0 or not chapter.leads_to:
        return None
    leads = _overview(session, chapter.leads_to[0].chapter_id)
    first = leads.concepts[0] if leads and leads.concepts else None
    return ConceptLink(concept_id=first.id, name=first.name) if first else None
