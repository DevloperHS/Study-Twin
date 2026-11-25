"""search: saved notes and one search box over notes, concepts, lesson text and past mistakes."""

from search.deps import get_embedder
from search.embedding import Embedder
from search.router import router

__all__ = ["Embedder", "get_embedder", "router"]
