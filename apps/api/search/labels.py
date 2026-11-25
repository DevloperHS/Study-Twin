"""Plain-text source lines for search results: "From your note in Differentiation, saved 3 days ago"."""

from __future__ import annotations

from datetime import datetime


def _plural(n: int, unit: str) -> str:
    return f"{n} {unit}{'' if n == 1 else 's'} ago"


def ago(then: datetime, now: datetime) -> str:
    seconds = (now - then).total_seconds()
    if seconds < 60:
        return "just now"
    minutes = int(seconds // 60)
    if minutes < 60:
        return _plural(minutes, "minute")
    hours = minutes // 60
    if hours < 24:
        return _plural(hours, "hour")
    days = hours // 24
    if days == 1:
        return "yesterday"
    if days < 14:
        return _plural(days, "day")
    if days < 30:
        return _plural(days // 7, "week")
    if days < 365:
        return _plural(days // 30, "month")
    return _plural(days // 365, "year")


def source_text(
    kind: str,
    *,
    chapter: str | None,
    concept: str | None = None,
    when: datetime | None = None,
    now: datetime | None = None,
) -> str:
    """`kind` is note, concept, explanation, mistake or belief. `when` and `now` give the age."""
    where = f" in {chapter}" if chapter else ""
    age = ago(when, now) if when and now else ""
    match kind:
        case "note":
            return f"From your note{where}, saved {age}"
        case "concept":
            return f"Concept{where}"
        case "explanation":
            return f"From the lesson on {concept}{where}"
        case "mistake":
            return f"From a question you got wrong{where}, {age}"
        case "belief":
            return f"From a mix-up we noticed on {concept}{where}, {age}"
    raise ValueError(f"unknown source kind: {kind}")
