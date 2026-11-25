"""Reciprocal rank fusion: merge ranked lists without comparing their scores."""

from __future__ import annotations

from collections.abc import Hashable, Sequence
from typing import TypeVar

K = TypeVar("K", bound=Hashable)

RRF_K = 60  # the usual constant: it keeps one list's first place from drowning everything else


def fuse(rankings: Sequence[Sequence[K]]) -> list[tuple[K, float]]:
    """Score of an item is the sum of 1 / (RRF_K + rank) over the lists that hold it (rank starts at 1).
    Best first; equal scores keep the order in which items were first seen."""
    scores: dict[K, float] = {}
    for ranking in rankings:
        for rank, key in enumerate(ranking, start=1):
            scores[key] = scores.get(key, 0.0) + 1 / (RRF_K + rank)
    return sorted(scores.items(), key=lambda kv: -kv[1])  # sorted() is stable
