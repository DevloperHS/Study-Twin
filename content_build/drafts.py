"""Shapes of the model's JSON replies. Flat on purpose: no free-form dicts, no defaults (the model API rejects them).

Unused text fields are sent as "" and unused numbers as 0; the prompts say so.
"""

from __future__ import annotations

from pydantic import BaseModel


class OverviewDraft(BaseModel):
    covers: str
    why_it_matters: str
    leads_to: str


class BlockDraft(BaseModel):
    kind: str  # "text" or "formula"
    body: str  # text blocks may hold inline $latex$; a formula block is the LaTeX itself
    formula_terms: list[str]  # LaTeX strings used in the block


class LessonDraft(BaseModel):
    blocks: list[BlockDraft]  # fundamentals first, then advanced


class OptionDraft(BaseModel):
    id: str
    text: str


class WrongBelief(BaseModel):
    option: str  # id of a wrong option
    belief_name: str  # a short name for the wrong belief, same name for the same belief
    belief_description: str


class Claim(BaseModel):
    """A statement in an option (or the key's number) that code re-computes.

    kind: derivative | equal | value | critical_points | units
    derivative: d^order/dvar^order of expr equals claimed (order 0 means 1)
    equal: expr equals claimed (as expressions)
    value: expr (its derivative if order > 0) at `at` ("x=2, y=3") equals claimed, within tolerance
    critical_points: real solutions of d(expr)/dvar = 0 are exactly the comma separated list in claimed
    units: the quantity expr ("3 meter/second * 2 second") equals claimed ("6 meter")
    The option is correct if and only if its claim is true. option "" marks the key's own number.
    """

    option: str
    kind: str
    expr: str
    var: str
    claimed: str
    at: str
    order: int
    tolerance: float
    unit: str


class QuestionDraft(BaseModel):
    purpose: str  # "A", "B" or "C"
    scenario: str
    prompt: str
    options: list[OptionDraft]
    correct: list[str]
    wrong_beliefs: list[WrongBelief]
    explanation: str
    claims: list[Claim]


class QuestionsDraft(BaseModel):
    questions: list[QuestionDraft]


class BlindAnswer(BaseModel):
    question: str  # "A", "B" or "C"
    working: str  # the checker's short working
    selected: list[str]  # option ids the checker would select


class BlindAnswers(BaseModel):
    answers: list[BlindAnswer]
