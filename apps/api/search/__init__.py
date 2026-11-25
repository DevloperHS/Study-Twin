"""search: saved notes and one search box over notes, concepts, lesson text and past mistakes."""

from search import erasure  # noqa: F401  (registers the erasure hook)
from search.deps import get_embedder
from search.embedding import Embedder
from search.reindex import reindex_pending
from search.router import router

__all__ = ["Embedder", "get_embedder", "reindex_pending", "router"]
