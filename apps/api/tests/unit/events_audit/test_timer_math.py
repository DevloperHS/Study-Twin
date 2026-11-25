from datetime import UTC, datetime, timedelta

from hypothesis import given
from hypothesis import strategies as st

from events_audit.timer import MAX_MINUTES, banked_seconds, cap_seconds

T0 = datetime(2026, 1, 1, tzinfo=UTC)


def test_cap_is_planned_minutes_and_never_more_than_an_hour():
    assert cap_seconds(25) == 1500
    assert cap_seconds(60) == 3600
    assert MAX_MINUTES == 60


def test_running_time_is_added_in_whole_seconds():
    assert banked_seconds(100, T0, T0 + timedelta(seconds=90.9), 3600) == 190


def test_paused_clock_adds_nothing():
    assert banked_seconds(100, None, T0 + timedelta(hours=5), 3600) == 100


def test_a_clock_that_moves_back_never_subtracts():
    assert banked_seconds(100, T0, T0 - timedelta(minutes=5), 3600) == 100


@given(st.integers(0, 3600), st.integers(1, 60), st.integers(0, 10**6), st.booleans())
def test_banked_time_is_bounded_and_never_decreases(active, minutes, later, running):
    cap = cap_seconds(minutes)
    start = min(active, cap)
    got = banked_seconds(start, T0 if running else None, T0 + timedelta(seconds=later), cap)
    assert start <= got <= cap
