"""Check a selection against the real text of one lesson block. The tap must fall inside it."""

from __future__ import annotations

import re

from explain.schemas import SpanSelection

MAX_SELECTION = 600
MAX_WORD = 60
MAX_CONCEPT = 100
_INLINE_FORMULA = re.compile(r"\$([^$]+)\$")


class SelectionError(ValueError):
    """The selection is not a valid part of the block."""


def formula_terms(body: str, block_kind: str = "text") -> list[str]:
    """LaTeX formulas of a block, in order. A formula block is one formula."""
    if block_kind == "formula":
        return [body]
    return [m.group(1) for m in _INLINE_FORMULA.finditer(body)]


def check_span(body: str, block_kind: str, sel: SpanSelection) -> str:
    """Return the selected text, or raise SelectionError."""
    if block_kind not in ("text", "formula"):
        raise SelectionError("this kind of block cannot be explained")
    if not 0 <= sel.start < sel.end <= len(body):
        raise SelectionError("the selection is outside the block")
    text = body[sel.start : sel.end]
    if not text.strip():
        raise SelectionError("the selection is empty")
    if len(text) > MAX_SELECTION:
        raise SelectionError("the selection is too long")
    if sel.kind == "word" and (len(text) > MAX_WORD or re.search(r"\s", text)):
        raise SelectionError("a word has no spaces")
    if sel.kind == "line" and "\n" in text:
        raise SelectionError("a line cannot cross a line break")
    if sel.kind == "concept" and ("\n" in text or len(text) > MAX_CONCEPT):
        raise SelectionError("a concept name is one short line")
    if sel.kind == "formula" and block_kind != "formula":
        inside = any(m.start(1) <= sel.start and sel.end <= m.end(1) for m in _INLINE_FORMULA.finditer(body))
        if not inside:
            raise SelectionError("the selection is not inside a formula")
    return text
