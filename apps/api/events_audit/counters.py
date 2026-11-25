"""Postgres-backed `llm.CounterStore`, so AI limits survive restarts and are shared by every process.

`add` is one atomic upsert. A key whose `expires_at` has passed reads as zero and restarts from the
new amount. LimitGate's check-then-add is serialized inside one gate; across processes a burst can
overshoot a limit by the number of requests racing at that moment (see docs/specs/events_audit.md).
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Engine, case, delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from db.session import system_session
from events_audit import tables as t
from llm.limits import Clock, utc_now

c = t.limit_counters.c


class DbCounterStore:
    def __init__(self, engine: Engine, clock: Clock = utc_now) -> None:
        self._engine = engine
        self._clock = clock

    def get(self, key: str) -> int:
        with system_session(self._engine) as s:
            return s.scalar(select(c.count).where(c.key == key, c.expires_at > self._clock())) or 0

    def add(self, key: str, amount: int, expires_at: datetime) -> int:
        row = pg_insert(t.limit_counters).values(key=key, count=amount, expires_at=expires_at)
        upsert = row.on_conflict_do_update(
            index_elements=[c.key],
            set_={
                "count": case((c.expires_at <= self._clock(), row.excluded.count), else_=c.count + row.excluded.count),
                "expires_at": row.excluded.expires_at,
            },
        ).returning(c.count)
        with system_session(self._engine) as s:
            return s.execute(upsert).scalar_one()

    def prune(self) -> int:
        """Delete expired counters. Run it from a periodic job."""
        with system_session(self._engine) as s:
            return s.execute(delete(t.limit_counters).where(c.expires_at <= self._clock())).rowcount
