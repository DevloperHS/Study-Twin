"""Cache for repeated explanations, keyed by (concept id, block id, level, style)."""

from __future__ import annotations

from collections import OrderedDict
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol


@dataclass(frozen=True)
class CacheKey:
    concept_id: str
    block_id: str
    level: str
    style: str


@dataclass(frozen=True)
class CachedExplanation:
    text: str
    model: str
    created_at: datetime


class ExplanationCache(Protocol):
    """The DB-backed implementation is wired by the integration step."""

    async def get(self, key: CacheKey) -> CachedExplanation | None: ...

    async def put(self, key: CacheKey, text: str, model: str) -> CachedExplanation: ...


class InMemoryExplanationCache:
    """Process-local cache, bounded: the least recently used entry goes first."""

    def __init__(self, max_entries: int = 5000) -> None:
        if max_entries < 1:
            raise ValueError("max_entries must be at least 1")
        self._max = max_entries
        self._items: OrderedDict[CacheKey, CachedExplanation] = OrderedDict()

    async def get(self, key: CacheKey) -> CachedExplanation | None:
        item = self._items.get(key)
        if item is not None:
            self._items.move_to_end(key)
        return item

    async def put(self, key: CacheKey, text: str, model: str) -> CachedExplanation:
        item = CachedExplanation(text=text, model=model, created_at=datetime.now(UTC))
        self._items[key] = item
        self._items.move_to_end(key)
        while len(self._items) > self._max:
            self._items.popitem(last=False)
        return item

    def __len__(self) -> int:
        return len(self._items)
