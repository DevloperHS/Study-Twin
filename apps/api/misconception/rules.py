"""Pure rules: how sure the evidence makes us, and how a diagnosis is worded.

Wording lives here and nowhere else. It never states a belief as a fact about the student.
"""

from collections.abc import Iterable

from core.schemas import BeliefStatus

# Weight of one wrong answer by how sure the student said they were (PRD 2.1: certain and wrong
# is the strongest sign of a wrong belief).
WEIGHT = {"guessing": 0.2, "fairly_sure": 0.35, "certain": 0.5}
CONFIRMATION_FACTOR = 1.5
MAX_EVIDENCE_FOR_CONCEPT = 5
MAX_BELIEF_CONFIDENCE = 0.99  # evidence never makes a diagnosis certain


def belief_confidence(pieces: Iterable[tuple[str, bool]]) -> float:
    """0..1 from (confidence level, was a confirmation question) of each distinct wrong question."""
    left = 1.0
    for level, is_confirmation in pieces:
        w = WEIGHT.get(level, WEIGHT["fairly_sure"]) * (CONFIRMATION_FACTOR if is_confirmation else 1.0)
        left *= 1.0 - min(w, 0.75)
    return round(min(1.0 - left, MAX_BELIEF_CONFIDENCE), 4)


def weak_concept_confidence(evidence_count: int, mastery: float) -> float:
    """How sure we are a concept is weak: more evidence and lower mastery raise it."""
    return round(min(evidence_count, MAX_EVIDENCE_FOR_CONCEPT) / MAX_EVIDENCE_FOR_CONCEPT * (1.0 - mastery), 4)


def humanize_key(key: str) -> str:
    return key.replace("-", " ").replace("_", " ").strip()


def _pieces(n: int) -> str:
    return "1 piece of evidence" if n == 1 else f"{n} separate pieces of evidence"


def wording(status: BeliefStatus, belief: str, evidence_count: int) -> str:
    """Plain words for one belief. Always hedged, always says what it rests on."""
    if status == BeliefStatus.RESOLVED:
        return f"Your answers once may have pointed to: {belief}. A later answer was right, so this may be sorted out."
    if status == BeliefStatus.CHALLENGED:
        return (f"You disagree that your answers point to: {belief}. "
                f"A person will review the evidence ({_pieces(evidence_count)}).")
    if status == BeliefStatus.CONFIRMED:
        return f"Your answers may show this belief: {belief}. It rests on {_pieces(evidence_count)}."
    return (f"One answer may point to this belief: {belief}. "
            f"It is a hypothesis based on {_pieces(evidence_count)}, not a verdict.")
