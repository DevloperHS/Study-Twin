"""Plain-words "Why this?" built only from what the student's attempts say."""

from datetime import datetime

from core.schemas import ConceptState
from revision.memory import Practice


def why_text(p: Practice, now: datetime) -> str:
    if p.state == ConceptState.SHAKY:
        counts = f" ({p.wrong} wrong of {p.total})" if p.total else ""
        text = f"{p.name} was shaky in {p.chapter}{counts}."
    else:
        text = f"{p.name} is due for review."
    days = p.days_since_practice(now)
    if days is not None:
        unit = "day" if days == 1 else "days"
        text += f" You last practised it {days} {unit} ago."
    return text
