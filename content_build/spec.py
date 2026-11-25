"""Chapter specs: what to build (concepts, difficulty, prerequisite edges, public references)."""

from __future__ import annotations

import graphlib

from pydantic import BaseModel, ConfigDict, Field


class ConceptSpec(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    name: str
    difficulty: int = Field(ge=1, le=5)
    prerequisites: list[str]
    sources: list[dict[str, str | None]]  # references only; the text we write is original
    brief: str  # a short pointer for the writer: what the concept covers, in our own words
    computational: bool = False  # True: the A question must carry computed claims


class ChapterSpec(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    subject: str
    title: str
    concepts: list[ConceptSpec]
    leads_to: str  # a short pointer for the overview writer


def concept_index(chapters: list[ChapterSpec]) -> dict[str, tuple[ChapterSpec, ConceptSpec]]:
    return {c.id: (ch, c) for ch in chapters for c in ch.concepts}


def ordered_concepts(chapters: list[ChapterSpec]) -> list[tuple[ChapterSpec, ConceptSpec]]:
    """Every concept once, prerequisites first (stable: spec order breaks ties)."""
    index = concept_index(chapters)
    done: list[str] = []
    seen: set[str] = set()

    def visit(cid: str, trail: tuple[str, ...]) -> None:
        if cid in seen or cid in trail or cid not in index:
            return
        for p in index[cid][1].prerequisites:
            visit(p, (*trail, cid))
        seen.add(cid)
        done.append(cid)

    for ch in chapters:
        for c in ch.concepts:
            visit(c.id, ())
    return [index[cid] for cid in done]


def chain_problems(chapters: list[ChapterSpec]) -> list[str]:
    problems: list[str] = []
    index = concept_index(chapters)
    for ch in chapters:
        if not 5 <= len(ch.concepts) <= 8:
            problems.append(f"{ch.id}: needs 5 to 8 concepts, has {len(ch.concepts)}")
        for c in ch.concepts:
            if not c.sources:
                problems.append(f"{c.id}: no sources")
            for p in c.prerequisites:
                if p not in index:
                    problems.append(f"{c.id}: unknown prerequisite {p}")
    graph = {cid: [p for p in c.prerequisites if p in index] for cid, (_, c) in index.items()}
    try:
        graphlib.TopologicalSorter(graph).prepare()
    except graphlib.CycleError as exc:
        problems.append(f"prerequisite cycle among concepts: {exc.args[1]}")
    return problems
