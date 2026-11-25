from datetime import UTC, datetime, timedelta

import pytest

from llm.errors import LimitReached
from llm.limits import InMemoryCounterStore, LimitGate, Limits


class FakeClock:
    def __init__(self, start: datetime):
        self.now = start

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **kw):
        self.now += timedelta(**kw)


def make(limits: Limits, start=None):
    clock = FakeClock(start or datetime(2026, 11, 25, 6, 0, 0, tzinfo=UTC))
    return LimitGate(InMemoryCounterStore(clock), limits, clock), clock


BIG = 10_000


def test_student_daily_limit_exact_boundary():
    gate, _ = make(Limits(explain_per_student_per_day=3, daily_call_cap=BIG, requests_per_minute=BIG))
    for _ in range(3):
        gate.acquire("student-aaaa")
    with pytest.raises(LimitReached) as e:
        gate.acquire("student-aaaa")
    assert e.value.kind == "student_daily"
    assert e.value.retry_after > 0


def test_students_are_independent():
    gate, _ = make(Limits(explain_per_student_per_day=1, daily_call_cap=BIG, requests_per_minute=BIG))
    gate.acquire("student-aaaa")
    gate.acquire("student-bbbb")
    with pytest.raises(LimitReached):
        gate.acquire("student-aaaa")


def test_student_day_resets_at_local_midnight():
    # 18:29 UTC is 23:59 in Asia/Kolkata (UTC+5:30).
    gate, clock = make(
        Limits(explain_per_student_per_day=1, daily_call_cap=BIG, requests_per_minute=BIG),
        datetime(2026, 11, 25, 18, 29, 0, tzinfo=UTC),
    )
    gate.acquire("student-aaaa")
    with pytest.raises(LimitReached) as e:
        gate.acquire("student-aaaa")
    assert e.value.retry_after == pytest.approx(60, abs=1)
    clock.advance(minutes=1)
    gate.acquire("student-aaaa")


def test_per_minute_limit_and_reset():
    gate, clock = make(Limits(explain_per_student_per_day=BIG, daily_call_cap=BIG, requests_per_minute=2))
    gate.acquire("student-aaaa")
    gate.acquire("student-aaaa")
    with pytest.raises(LimitReached) as e:
        gate.acquire("student-aaaa")
    assert e.value.kind == "per_minute"
    assert 0 < e.value.retry_after <= 60
    clock.advance(seconds=61)
    gate.acquire("student-aaaa")


def test_global_cap_stops_everyone_and_resets_at_pacific_midnight():
    # 07:59 UTC on 25 Nov is 23:59 on 24 Nov in Pacific time (UTC-8).
    gate, clock = make(
        Limits(explain_per_student_per_day=BIG, daily_call_cap=2, requests_per_minute=BIG),
        datetime(2026, 11, 25, 7, 59, 0, tzinfo=UTC),
    )
    gate.acquire("student-aaaa")
    gate.acquire("student-bbbb", kind="other")
    with pytest.raises(LimitReached) as e:
        gate.acquire("student-cccc")
    assert e.value.kind == "daily_cap"
    clock.advance(minutes=1)
    gate.acquire("student-cccc")


def test_other_kind_skips_student_daily_limit_but_counts_elsewhere():
    gate, _ = make(Limits(explain_per_student_per_day=1, daily_call_cap=3, requests_per_minute=BIG))
    gate.acquire("student-aaaa")  # explain, uses the student's one
    gate.acquire("student-aaaa", kind="other")
    gate.acquire("student-aaaa", kind="other")
    with pytest.raises(LimitReached) as e:
        gate.acquire("student-aaaa", kind="other")
    assert e.value.kind == "daily_cap"


def test_refused_call_consumes_nothing():
    store_clock = FakeClock(datetime(2026, 11, 25, 6, 0, tzinfo=UTC))
    store = InMemoryCounterStore(store_clock)
    gate = LimitGate(store, Limits(explain_per_student_per_day=1, daily_call_cap=BIG, requests_per_minute=BIG), store_clock)
    gate.acquire("student-aaaa")
    for _ in range(5):
        with pytest.raises(LimitReached):
            gate.acquire("student-aaaa")
    assert store.get("cap:2026-11-24") == 1  # only the one accepted call


def test_store_expires_old_keys():
    clock = FakeClock(datetime(2026, 11, 25, 6, 0, tzinfo=UTC))
    store = InMemoryCounterStore(clock)
    store.add("k", 2, clock.now + timedelta(seconds=10))
    assert store.get("k") == 2
    clock.advance(seconds=11)
    assert store.get("k") == 0


def test_limits_from_env():
    l = Limits.from_env(
        {"AI_EXPLAIN_PER_STUDENT_PER_DAY": "4", "AI_DAILY_CALL_CAP": "9", "API_REQUESTS_PER_MINUTE": "7"}
    )
    assert (l.explain_per_student_per_day, l.daily_call_cap, l.requests_per_minute) == (4, 9, 7)
    assert Limits.from_env({}) == Limits(10, 200, 60)
