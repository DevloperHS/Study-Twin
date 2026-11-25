"""Limits (PRD 4.9): per-student daily explanations, requests per minute, daily call cap.

Pure logic. The clock and the counter store are injected so tests control time and a
database store can replace the in-process one later.
"""

from __future__ import annotations

import threading
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal, Protocol
from zoneinfo import ZoneInfo

from llm.errors import LimitReached

Clock = Callable[[], datetime]  # must return a timezone-aware datetime

STUDENT_TZ = ZoneInfo("Asia/Kolkata")  # the student's day
CAP_TZ = ZoneInfo("America/Los_Angeles")  # Google resets its daily quota at midnight Pacific

CallKind = Literal["explain", "other"]


def utc_now() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class Limits:
    explain_per_student_per_day: int = 10
    daily_call_cap: int = 200
    requests_per_minute: int = 60

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> Limits:
        d = cls()
        return cls(
            explain_per_student_per_day=int(
                env.get("AI_EXPLAIN_PER_STUDENT_PER_DAY") or d.explain_per_student_per_day
            ),
            daily_call_cap=int(env.get("AI_DAILY_CALL_CAP") or d.daily_call_cap),
            requests_per_minute=int(env.get("API_REQUESTS_PER_MINUTE") or d.requests_per_minute),
        )


class CounterStore(Protocol):
    """Counts under a key. A key stops mattering at `expires_at`."""

    def get(self, key: str) -> int: ...

    def add(self, key: str, amount: int, expires_at: datetime) -> int: ...


class InMemoryCounterStore:
    def __init__(self, clock: Clock = utc_now) -> None:
        self._clock = clock
        self._data: dict[str, tuple[int, datetime]] = {}

    def _prune(self) -> None:
        now = self._clock()
        for k in [k for k, (_, exp) in self._data.items() if exp <= now]:
            del self._data[k]

    def get(self, key: str) -> int:
        self._prune()
        return self._data.get(key, (0, None))[0]

    def add(self, key: str, amount: int, expires_at: datetime) -> int:
        self._prune()
        count = self._data.get(key, (0, None))[0] + amount
        self._data[key] = (count, expires_at)
        return count


def _next_midnight(now: datetime, tz: ZoneInfo) -> datetime:
    local = now.astimezone(tz)
    next_day = datetime.combine(local.date() + timedelta(days=1), datetime.min.time(), tzinfo=tz)
    return next_day.astimezone(UTC)


class LimitGate:
    """Call `acquire` before a model call. It raises LimitReached or counts the call.

    kind "explain": counts against all three limits (student's day, minute, global cap).
    kind "other": minute and global cap only (feedback, search embeddings, content jobs).
    A refused call consumes nothing.
    """

    def __init__(
        self,
        store: CounterStore | None = None,
        limits: Limits | None = None,
        clock: Clock = utc_now,
    ) -> None:
        self._clock = clock
        self._store = store or InMemoryCounterStore(clock)
        self.limits = limits or Limits()
        self._lock = threading.Lock()

    def acquire(self, anon_id: str, kind: CallKind = "explain") -> None:
        now = self._clock()
        day_end = _next_midnight(now, STUDENT_TZ)
        cap_end = _next_midnight(now, CAP_TZ)
        minute_start = now.replace(second=0, microsecond=0)
        minute_end = minute_start + timedelta(minutes=1)

        day_key = f"explain:{anon_id}:{now.astimezone(STUDENT_TZ).date()}"
        minute_key = f"rpm:{anon_id}:{minute_start.isoformat()}"
        cap_key = f"cap:{now.astimezone(CAP_TZ).date()}"

        def wait(until: datetime) -> float:
            return max((until - now).total_seconds(), 0.0)

        with self._lock:
            if self._store.get(minute_key) >= self.limits.requests_per_minute:
                raise LimitReached(
                    "per_minute", "too many requests this minute", retry_after=wait(minute_end)
                )
            if self._store.get(cap_key) >= self.limits.daily_call_cap:
                raise LimitReached(
                    "daily_cap", "the daily AI call cap is reached", retry_after=wait(cap_end)
                )
            if (
                kind == "explain"
                and self._store.get(day_key) >= self.limits.explain_per_student_per_day
            ):
                raise LimitReached(
                    "student_daily",
                    "the daily explanation limit is reached",
                    retry_after=wait(day_end),
                )
            self._store.add(minute_key, 1, minute_end)
            self._store.add(cap_key, 1, cap_end)
            if kind == "explain":
                self._store.add(day_key, 1, day_end)
