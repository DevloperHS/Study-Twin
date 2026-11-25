"""Forgetting estimate (PRD 2.7). Starting rules, tuned later against real outcomes."""

from datetime import datetime

from core.schemas import Confidence, MemoryState

DUE_THRESHOLD = 0.7
MAX_STABILITY_DAYS = 365.0
_RECALL_AT_ONE_STABILITY = 0.9
_CONFIDENCE_GAIN = {Confidence.GUESSING: 0.5, Confidence.FAIRLY_SURE: 1.0, Confidence.CERTAIN: 1.2}


def _check_difficulty(difficulty: float) -> None:
    if not 0.0 <= difficulty <= 1.0:
        raise ValueError("difficulty must be between 0 and 1")


def _starting_stability(difficulty: float) -> float:
    """Days a first (or reset) memory lasts: 2.0 for easy, 0.5 for hard concepts."""
    return 2.0 - 1.5 * difficulty


def initial_memory(practised_at: datetime, difficulty: float) -> MemoryState:
    _check_difficulty(difficulty)
    return MemoryState(stability_days=_starting_stability(difficulty), last_practised=practised_at)


def recall_probability(memory: MemoryState, now: datetime) -> float:
    elapsed = max(0.0, (now - memory.last_practised).total_seconds() / 86400)
    return _RECALL_AT_ONE_STABILITY ** (elapsed / memory.stability_days)


def review(
    memory: MemoryState,
    now: datetime,
    correct: bool,
    difficulty: float,
    confidence: Confidence,
) -> MemoryState:
    """Memory after a review. Correct makes it last longer; failure resets it."""
    _check_difficulty(difficulty)
    if not correct:
        return MemoryState(stability_days=_starting_stability(difficulty), last_practised=now)

    forgotten = 1 - recall_probability(memory, now)  # recalling after a longer gap helps more
    growth = (0.8 + 1.6 * (1 - difficulty)) * _CONFIDENCE_GAIN[confidence] * (1 + forgotten)
    stability = min(MAX_STABILITY_DAYS, memory.stability_days * (1 + growth))
    return MemoryState(stability_days=stability, last_practised=now)


def is_due(recall_p: float, threshold: float = DUE_THRESHOLD) -> bool:
    return recall_p < threshold
