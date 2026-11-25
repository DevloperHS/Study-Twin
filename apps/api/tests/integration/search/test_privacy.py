"""PRD 2.11: no email or phone number goes to the embedding model.

The embedder here is the real one on a dead port, with its call log in hand: every attempt to send
text is logged (as a failure), so an empty log proves nothing was sent.
"""

import pytest

from tests.integration.search.test_embeddings import put_vector


def test_the_log_does_see_an_ordinary_note(student, offline_sink):
    student.save_note("an ordinary note about slopes")
    assert len(offline_sink.records) == 1  # tried to send, and failed on the dead port


@pytest.mark.parametrize("secret", ["write to teacher@example.com", "call me on +91 98765 43210"])
def test_a_note_with_contact_details_is_never_sent_but_is_kept_and_searchable(student, offline_sink, secret):
    note = student.save_note(f"remember to {secret} about limits")
    assert offline_sink.records == []
    assert note["embedding_status"] == "skipped_private"
    assert student.search("remember limits")["results"][0]["id"] == note["id"]
    assert offline_sink.records == []  # search did not send it later either (reindex skips it)


def test_editing_a_note_to_add_an_email_stops_it_being_sent(student, offline_sink):
    note = student.save_note("clean text")
    offline_sink.records.clear()
    edited = student.patch(f"/notes/{note['id']}", {"note": "sir is at sir@example.com"}).json()
    assert edited["embedding_status"] == "skipped_private"
    assert offline_sink.records == []


def test_a_search_query_with_contact_details_is_never_sent(student, owner_engine, offline_sink):
    note = student.save_note("limits and continuity")
    put_vector(owner_engine, note["id"])  # a student with vectors: search would normally embed the query
    offline_sink.records.clear()
    found = student.search("limits 98765 43210")
    assert offline_sink.records == []
    assert found["mode"] == "keyword_only"


def test_a_clean_query_is_sent_when_the_student_has_vectors(student, owner_engine, offline_sink):
    note = student.save_note("limits and continuity")
    put_vector(owner_engine, note["id"])
    offline_sink.records.clear()
    student.search("limits")
    assert len(offline_sink.records) == 1
