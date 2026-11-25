"""The rule for when "off" still counts. Pure: the clock and the session state are passed in."""

from datetime import UTC, datetime, timedelta

import pytest

from identity_consent.preferences import DEFAULT_FREQUENCY, OFF_MAX, resolve

NOW = datetime(2026, 11, 25, 10, 0, tzinfo=UTC)


def off(until, session_id="s1"):
    return {"question_frequency": "after_section", "off": {"until": until.isoformat(), "session_id": session_id}}


def test_default_when_nothing_saved():
    assert resolve({}, NOW, None) == (DEFAULT_FREQUENCY, None)


def test_saved_value_is_used():
    assert resolve({"question_frequency": "after_section"}, NOW, None) == ("after_section", None)


@pytest.mark.parametrize("status", ["active", "paused"])
def test_off_holds_while_the_session_goes_on(status):
    until = NOW + timedelta(hours=1)
    assert resolve(off(until), NOW, status) == ("off", until)


@pytest.mark.parametrize("status", ["completed", "interrupted", None])
def test_off_ends_with_the_session(status):
    assert resolve(off(NOW + timedelta(hours=1)), NOW, status) == ("after_section", None)


def test_off_ends_at_the_expiry_even_if_the_session_is_still_open():
    assert resolve(off(NOW), NOW, "active") == ("after_section", None)
    assert resolve(off(NOW - timedelta(seconds=1)), NOW, "active") == ("after_section", None)


def test_off_without_a_session_lasts_until_the_expiry():
    until = NOW + timedelta(hours=1)
    assert resolve(off(until, session_id=None), NOW, None) == ("off", until)


@pytest.mark.parametrize("junk", [{"until": "not a date"}, {"until": None}, {}, "x", 5])
def test_a_damaged_override_never_turns_questions_off(junk):
    assert resolve({"question_frequency": "after_section", "off": junk}, NOW, "active")[0] == "after_section"


def test_an_unknown_saved_value_falls_back_to_the_default():
    assert resolve({"question_frequency": "whenever"}, NOW, None)[0] == DEFAULT_FREQUENCY


def test_the_cap_is_a_few_hours():
    assert timedelta(hours=1) <= OFF_MAX <= timedelta(hours=8)
