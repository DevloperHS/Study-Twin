"""Database ids derived from file ids (UUIDv5), so re-importing finds the same rows without any lookup table."""

import uuid

NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "studytwin/content")
MAX_VERSION = 99
OVERVIEW_KIND = "chapter_overview"  # lesson_blocks.kind of a chapter overview


def concept_uuid(concept_id: str) -> uuid.UUID:
    return uuid.uuid5(NAMESPACE, f"concept:{concept_id}")


def chapter_uuid(subject: str, chapter: str) -> uuid.UUID:
    return uuid.uuid5(NAMESPACE, f"chapter:{subject}/{chapter}")


def block_uuid(block_id: str, version: int) -> uuid.UUID:
    return uuid.uuid5(NAMESPACE, f"block:{block_id}:{version}")


def question_uuid(question_id: str, version: int) -> uuid.UUID:
    return uuid.uuid5(NAMESPACE, f"question:{question_id}:{version}")


def block_position(ordinal: int, version: int) -> int:
    """lesson_blocks is unique on (concept, position): two versions of one block need two positions.
    Ordinal is the teaching order (1-based; 0 is the chapter overview)."""
    return ordinal * 100 + (version - 1)


def ordinal_of(position: int) -> int:
    return position // 100
