"""Well-formed test records (test data, not product content)."""

from __future__ import annotations

from content_build.drafts import (
    BlockDraft,
    LessonDraft,
    OptionDraft,
    OverviewDraft,
    QuestionDraft,
    WrongBelief,
)
from content_build.records import ConceptRecord

SCENES = {
    "A": "A courier schedules deliveries across a hill town on rainy mornings.",
    "B": "A bakery oven warms slowly while the baker prepares trays.",
    "C": "Two students compare readings from a borrowed science kit.",
}


def question(purpose: str, concept_tag: str = "x") -> QuestionDraft:
    n = 4 if purpose == "A" else 5
    ids = "abcde"[:n]
    correct = ["b"] if purpose == "A" else ["a", "c"]
    wrong = [i for i in ids if i not in correct]
    return QuestionDraft(
        purpose=purpose, scenario=f"{SCENES[purpose]} ({concept_tag})", prompt="Select the right option.",
        options=[OptionDraft(id=i, text=f"option {i} of {purpose}") for i in ids], correct=correct,
        wrong_beliefs=[WrongBelief(option=o, belief_name=f"belief {o}", belief_description="a wrong idea") for o in wrong],
        explanation="Because of the rule.", claims=[])


def lesson() -> LessonDraft:
    return LessonDraft(blocks=[
        BlockDraft(kind="text", body="The idea in words with $x^2$.", formula_terms=["x^2"]),
        BlockDraft(kind="formula", body=r"\frac{d}{dx}x^2=2x", formula_terms=[r"\frac{d}{dx}x^2=2x"]),
    ])


def record(concept: str, chapter: str, state: str = "done") -> ConceptRecord:
    return ConceptRecord(concept=concept, chapter=chapter, state=state, lesson=lesson(),
                         questions=[question(p, concept) for p in "ABC"], drafted=3)


OVERVIEW = OverviewDraft(covers="Covers things.", why_it_matters="Matters.", leads_to="Leads on.")
