"""Chapter lookups on top of content_topic: ids from titles and titles for the source lines."""

from __future__ import annotations

from sqlalchemy.orm import Session

from content_topic.chapters import list_chapters


def chapter_titles(session: Session, subjects: set[str]) -> dict[tuple[str, str], str]:
    """(subject, chapter slug) -> the chapter's title, for approved chapters."""
    return {(c.subject, c.slug): c.title for subject in subjects for c in list_chapters(session, subject)}


def title_of(titles: dict[tuple[str, str], str], subject: str | None, slug: str | None) -> str | None:
    if not subject or not slug:
        return None
    return titles.get((subject, slug)) or slug.replace("-", " ").replace("_", " ").capitalize()
