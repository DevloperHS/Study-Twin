"""Personalised animation plan. CODE ONLY: the AI never chooses a variant, a start or a pace.

`plan()` is a pure function of plain data, so it is testable without a database. It never states a fact about the
student: it reports evidence ("based on 3 wrong of 4") and talks about wrong beliefs only as possibilities.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass
from typing import Any

STATES = ("not_seen", "shaky", "understood", "solid")
ACTIVE_BELIEF_ORDER = ("confirmed", "hypothesis")  # which wrong beliefs steer the start, strongest first


@dataclass(frozen=True, slots=True)
class BeliefFact:
    key: str  # belief id, as in the answer keys
    status: str  # hypothesis | confirmed | resolved | challenged


@dataclass(frozen=True, slots=True)
class Plan:
    variant: str  # small_steps | standard | short
    start: dict[str, Any] | None  # param overrides of the start case that exposes a wrong belief, else None
    pace: str  # slow | normal | fast
    steps_on: bool  # "show the steps" on by default
    reason: str  # one plain sentence for the student


def _start_for(beliefs: list[BeliefFact], starts: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    for status in ACTIVE_BELIEF_ORDER:
        for key in sorted(b.key for b in beliefs if b.status == status and b.key in starts):
            return copy.deepcopy(starts[key])
    return None


def plan(state: str, evidence_count: int, wrong_count: int, beliefs: list[BeliefFact] | tuple[BeliefFact, ...],
         belief_starts: dict[str, dict[str, Any]]) -> Plan:
    """state: Not seen, Shaky, Understood or Solid (as `not_seen`...). belief_starts: belief id -> start case."""
    if state not in STATES:
        raise ValueError(f"unknown state {state!r}")
    if evidence_count < 0 or not 0 <= wrong_count <= evidence_count:
        raise ValueError("evidence counts must satisfy 0 <= wrong <= total")
    evidence = f"based on {wrong_count} wrong of {evidence_count}"
    start = _start_for(list(beliefs), belief_starts)

    if state == "not_seen":
        variant, pace, steps_on = "small_steps", "slow", True
        reason = "You have not practised this yet, so it goes in small steps with the steps shown"
    elif state == "shaky":
        variant, pace, steps_on = "small_steps", "slow", True
        reason = f"Your answers on this are mixed ({evidence}), so it goes in smaller steps with the steps shown"
    elif state == "understood":
        variant, pace, steps_on = "standard", "normal", False
        reason = f"It plays at the usual size and speed ({evidence})"
    else:
        variant, pace, steps_on = "short", "fast", False
        reason = f"It plays the short version ({evidence})"
    if start is not None:
        reason += ", and it starts from a case that shows a slip your recent answers may point to"
    return Plan(variant, start, pace, steps_on, reason + ".")
