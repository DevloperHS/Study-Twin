"""Hybrid search with the real embedding model: meaning finds what keywords cannot."""

import pytest

pytestmark = pytest.mark.gemini

RELATED = "A function's instantaneous rate of change is the steepness of its tangent line."
UNRELATED_1 = "Mitochondria produce ATP, the energy currency of the cell."
UNRELATED_2 = "The French Revolution began in 1789 with the fall of the Bastille."
QUERY = "gradient of a graph at one point"  # shares no word with any note


def test_a_related_note_ranks_above_unrelated_ones_with_no_shared_keyword(student, gemini):
    # Saved while the AI is unreachable (the default): all three wait for a vector.
    related = student.save_note(RELATED)
    biology = student.save_note(UNRELATED_1)
    history = student.save_note(UNRELATED_2)
    assert {n["embedding_status"] for n in (related, biology, history)} == {"pending"}

    gemini.use()  # the AI is back: search first embeds the waiting notes, then the query
    found = student.search(QUERY)

    assert found["mode"] == "hybrid"
    assert found["notice"] is None
    ranked = [r["id"] for r in found["results"] if r["type"] == "note"]
    assert ranked[0] == related["id"]
    assert ranked.index(related["id"]) < min(
        (ranked.index(n["id"]) for n in (biology, history) if n["id"] in ranked), default=len(ranked)
    )
    assert all(student.get(f"/notes/{n['id']}").json()["embedding_status"] == "ready" for n in (related, biology))
    assert len(gemini.sink.records) == 2  # one batch for the waiting notes, one for the query
    assert all(r.outcome == "ok" for r in gemini.sink.records)

