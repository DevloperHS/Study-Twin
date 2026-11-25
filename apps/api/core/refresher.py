"""Future-topic revision: which prerequisites get a short refresher (PRD 2.7)."""

from collections.abc import Sequence

from core.schemas import ConceptState, PrerequisiteStatus, Refresher

MAX_REFRESHERS = 2


def _reason(p: PrerequisiteStatus) -> str:
    if p.state == ConceptState.SHAKY:
        where = f" in {p.source_chapter}" if p.source_chapter else ""
        counts = f" ({p.wrong} wrong of {p.total})" if p.wrong is not None and p.total else ""
        return f"{p.name} was shaky{where}{counts}. You need it here."
    ago = ""
    if p.days_since_practice is not None:
        unit = "day" if p.days_since_practice == 1 else "days"
        ago = f" You last practised it {p.days_since_practice} {unit} ago."
    return f"{p.name} is due for review.{ago} You need it here."


def select_refreshers(
    prerequisites: Sequence[PrerequisiteStatus], max_count: int = MAX_REFRESHERS
) -> list[Refresher]:
    """Shaky or due prerequisites, shaky first then weakest, capped at 2 per session."""
    limit = max(0, min(max_count, MAX_REFRESHERS))
    needing = [
        p for p in prerequisites
        if p.state != ConceptState.NOT_SEEN and (p.state == ConceptState.SHAKY or p.due)
    ]
    needing.sort(key=lambda p: (p.state != ConceptState.SHAKY, p.mastery, p.concept_id))
    return [Refresher(concept_id=p.concept_id, reason=_reason(p)) for p in needing[:limit]]
