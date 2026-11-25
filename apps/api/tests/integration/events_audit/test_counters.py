import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine, text

from events_audit import DbCounterStore
from llm import LimitGate, LimitReached, Limits


@pytest.fixture
def store(app_engine, clock):
    return DbCounterStore(app_engine, clock)


def key(name):
    return f"{name}:{uuid.uuid4()}"


def test_counts_add_up_and_unknown_keys_are_zero(store, clock):
    k = key("a")
    assert store.get(k) == 0
    assert store.add(k, 1, clock() + timedelta(hours=1)) == 1
    assert store.add(k, 4, clock() + timedelta(hours=1)) == 5
    assert store.get(k) == 5


def test_a_key_stops_mattering_at_its_expiry_and_starts_again_from_zero(store, clock):
    k = key("b")
    store.add(k, 3, clock() + timedelta(minutes=1))
    clock.advance(seconds=59)
    assert store.get(k) == 3
    clock.advance(seconds=1)
    assert store.get(k) == 0
    assert store.add(k, 1, clock() + timedelta(minutes=1)) == 1


def test_simultaneous_adds_are_not_lost(store, clock):
    k = key("c")
    exp = clock() + timedelta(hours=1)
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda _: store.add(k, 1, exp), range(40)))
    assert store.get(k) == 40


def test_prune_removes_only_expired_keys(store, clock, owner_engine):
    gone, kept = key("gone"), key("kept")
    store.add(gone, 1, clock() + timedelta(minutes=1))
    store.add(kept, 1, clock() + timedelta(days=1))
    clock.advance(minutes=5)
    assert store.prune() >= 1
    with owner_engine.connect() as c:
        left = set(c.execute(text("SELECT key FROM events_audit.limit_counters")).scalars())
    assert gone not in left and kept in left


def test_counts_survive_a_restart(app_engine, clock):
    k = key("d")
    DbCounterStore(app_engine, clock).add(k, 2, clock() + timedelta(hours=1))
    fresh_engine = create_engine(app_engine.url)  # a new process would build a new engine
    try:
        assert DbCounterStore(fresh_engine, clock).get(k) == 2
    finally:
        fresh_engine.dispose()


def two_gates(app_engine, clock, limits):
    """Two LimitGate objects, each with its own engine and store, as two server processes would have."""
    e2 = create_engine(app_engine.url)
    return (LimitGate(DbCounterStore(app_engine, clock), limits, clock),
            LimitGate(DbCounterStore(e2, clock), limits, clock), e2)


def test_per_student_daily_limit_holds_across_two_gates(app_engine, clock):
    g1, g2, e2 = two_gates(app_engine, clock, Limits(explain_per_student_per_day=3, daily_call_cap=1000, requests_per_minute=1000))
    try:
        s = key("anon-student")
        g1.acquire(s)
        g2.acquire(s)
        g1.acquire(s)
        for gate in (g1, g2):
            with pytest.raises(LimitReached) as e:
                gate.acquire(s)
            assert e.value.kind == "student_daily"
        g2.acquire(key("anon-other"))  # another student is unaffected
        g1.acquire(s, kind="other")  # non-explain calls do not use the explain allowance
    finally:
        e2.dispose()


def test_global_daily_cap_holds_across_two_gates_and_students(app_engine, clock):
    g1, g2, e2 = two_gates(app_engine, clock, Limits(explain_per_student_per_day=100, daily_call_cap=4, requests_per_minute=1000))
    try:
        clock.now = datetime(2041, 6, 15, 12, tzinfo=UTC)  # a day no other test uses: the cap counter is global
        for i in range(4):
            (g1 if i % 2 == 0 else g2).acquire(key("anon-x"))
        with pytest.raises(LimitReached):
            g1.acquire(key("anon-y"), kind="other")
        with pytest.raises(LimitReached):
            g2.acquire(key("anon-z"))
    finally:
        e2.dispose()


def test_per_minute_limit_then_it_resets(app_engine, clock):
    g1, g2, e2 = two_gates(app_engine, clock, Limits(explain_per_student_per_day=100, daily_call_cap=10**6, requests_per_minute=2))
    try:
        s = key("anon-rpm")
        g1.acquire(s)
        g2.acquire(s)
        with pytest.raises(LimitReached):
            g1.acquire(s)
        clock.advance(minutes=1)
        g1.acquire(s)
    finally:
        e2.dispose()


def test_a_refused_call_consumes_nothing(app_engine, clock):
    g1, g2, e2 = two_gates(app_engine, clock, Limits(explain_per_student_per_day=1, daily_call_cap=10**6, requests_per_minute=1000))
    try:
        s = key("anon-refused")
        g1.acquire(s)
        for _ in range(5):
            with pytest.raises(LimitReached):
                g2.acquire(s)
        store = DbCounterStore(app_engine, clock)
        minute = [k for k in _keys(app_engine) if k.startswith(f"rpm:{s}")]
        assert sum(store.get(k) for k in minute) == 1
    finally:
        e2.dispose()


def _keys(engine):
    with engine.connect() as c:
        return list(c.execute(text("SELECT key FROM events_audit.limit_counters")).scalars())
