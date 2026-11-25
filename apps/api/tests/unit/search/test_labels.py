from datetime import UTC, datetime, timedelta

import pytest

from search.labels import ago, source_text

NOW = datetime(2026, 5, 20, 12, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    ("delta", "expected"),
    [
        (timedelta(seconds=20), "just now"),
        (timedelta(minutes=1), "1 minute ago"),
        (timedelta(minutes=45), "45 minutes ago"),
        (timedelta(hours=1), "1 hour ago"),
        (timedelta(hours=5), "5 hours ago"),
        (timedelta(days=1, hours=2), "yesterday"),
        (timedelta(days=3, hours=1), "3 days ago"),
        (timedelta(days=13), "13 days ago"),
        (timedelta(days=14), "2 weeks ago"),
        (timedelta(days=45), "1 month ago"),
        (timedelta(days=400), "1 year ago"),
        (timedelta(days=800), "2 years ago"),
        (timedelta(seconds=-5), "just now"),
    ],
)
def test_ago_is_plain_text(delta, expected):
    assert ago(NOW - delta, NOW) == expected


def test_note_source_names_the_chapter_and_age():
    then = NOW - timedelta(days=3)
    assert source_text("note", chapter="Differentiation", when=then, now=NOW) == (
        "From your note in Differentiation, saved 3 days ago"
    )


def test_note_without_a_chapter_still_reads_well():
    assert source_text("note", chapter=None, when=NOW - timedelta(days=1), now=NOW) == (
        "From your note, saved yesterday"
    )


def test_each_kind_has_its_own_wording():
    assert source_text("concept", chapter="Motion") == "Concept in Motion"
    assert source_text("explanation", chapter="Motion", concept="Speed") == "From the lesson on Speed in Motion"
    assert source_text("mistake", chapter="Motion", when=NOW - timedelta(days=2), now=NOW) == (
        "From a question you got wrong in Motion, 2 days ago"
    )
    assert source_text("belief", chapter="Motion", concept="Speed", when=NOW, now=NOW) == (
        "From a mix-up we noticed on Speed in Motion, just now"
    )
