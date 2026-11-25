"""Prompt builder: the approved lesson is the source, the model explains only from it. Pure, no I/O."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from llm import contains_personal_data

MAX_SOURCE_CHARS = 8000

SYSTEM = (
    "You are a patient tutor for school students. You explain a part of a lesson that a person has already "
    "reviewed. Use ONLY the lesson text given under LESSON. Do not add facts, numbers or formulas that are not in "
    "it. If the lesson does not cover what was selected, say so in one sentence: 'The lesson does not cover "
    "this.' and point to the closest part of the lesson. Write plain words, short sentences, no greeting. Write "
    "formulas in LaTeX between dollar signs. Never ask for or mention personal details."
)

_LEVEL = {
    "basic": "The student is new to this topic: use everyday words and explain every term.",
    "standard": "The student knows the basics: be clear and brief.",
    "advanced": "The student is strong: be precise and concise, use correct terms.",
}

_MODE = {
    "explain": "Explain the selected part and how it fits in the lesson, in at most 120 words.",
    "simpler": "Explain the selected part again in simpler words and shorter sentences, in at most 80 words.",
    "steps": "Show the selected part step by step as a numbered list, using only the steps the lesson supports.",
    "example": (
        "Give one short example of the selected part that uses only ideas from the lesson. "
        "Say that the example is new and not from the lesson."
    ),
}


@dataclass(frozen=True)
class SourceBlock:
    id: uuid.UUID
    kind: str
    body: str


@dataclass(frozen=True)
class BuiltPrompt:
    system: str
    prompt: str
    source_block_ids: list[uuid.UUID]


def _render(block: SourceBlock) -> str:
    return f"[{block.kind}] {block.body.strip()}"


def build_prompt(
    concept_name: str,
    selected_block: SourceBlock,
    context_blocks: list[SourceBlock],
    *,
    selected_text: str,
    mode: str,
    level: str,
) -> BuiltPrompt:
    """The selected block always goes in. Context blocks follow in lesson order until the cap is reached.
    A context block holding an email or phone number is left out instead of failing the request."""
    used = [selected_block]
    size = len(selected_block.body)
    for b in context_blocks:
        if b.id == selected_block.id or contains_personal_data(b.body):
            continue
        if size + len(b.body) > MAX_SOURCE_CHARS:
            continue
        used.append(b)
        size += len(b.body)
    lesson = "\n\n".join(_render(b) for b in used)
    prompt = (
        f"CONCEPT: {concept_name}\n\n"
        f"LESSON:\n{lesson}\n\n"
        f"SELECTED (from the first lesson block): {selected_text}\n\n"
        f"LEVEL: {_LEVEL[level]}\n"
        f"TASK: {_MODE[mode]}"
    )
    return BuiltPrompt(system=SYSTEM, prompt=prompt, source_block_ids=[b.id for b in used])
