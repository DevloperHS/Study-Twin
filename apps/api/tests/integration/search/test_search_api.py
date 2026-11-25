"""Search (US-16) without the AI: keyword search, filters, approved-only content, own mistakes, fallback."""

import re
import uuid

import pytest

from tests.integration.search.conftest import seed_mistake
from tests.integration.search.test_embeddings import put_vector


def ids(response: dict) -> list[str]:
    return [r["id"] for r in response["results"]]


def types(response: dict) -> list[str]:
    return [r["type"] for r in response["results"]]


# --- notes ---------------------------------------------------------------------------------


def test_keyword_search_finds_a_note_that_has_no_embedding(student, content):
    note = student.save_note("The tangent touches the curve at exactly one point.",
                             source_block_id=str(content.block[("slope", 1)]))
    assert note["embedding_status"] == "pending"
    found = student.search("tangent curve")
    assert found["mode"] == "keyword_only"
    top = found["results"][0]
    assert (top["type"], top["id"]) == ("note", note["id"])
    assert re.fullmatch(r"From your note in Differentiation, saved just now", top["source"])
    assert top["link"] == {"concept_id": str(content.concept["slope"]), "chapter_id": str(content.chapter["slope"]),
                           "block_id": str(content.block[("slope", 1)]), "note_id": note["id"], "question_id": None}
    assert "tangent" in top["snippet"]


def test_note_without_a_chapter_still_has_a_plain_source(student):
    student.save_note("Zeppelin invented in 1900s")
    top = student.search("zeppelin")["results"][0]
    assert top["source"].startswith("From your note, saved ")


def test_search_covers_the_students_own_words_too(student):
    student.save_note("highlighted line", note="remember the quokka trick")
    assert student.search("quokka")["results"][0]["type"] == "note"


def test_a_student_never_sees_another_students_notes(student, other_student):
    student.save_note("a private narwhal fact")
    other_student.save_note("a public walrus fact")
    assert student.search("narwhal")["results"] != []
    assert other_student.search("narwhal")["results"] == []
    assert student.search("walrus")["results"] == []


def test_edited_text_is_what_search_finds(student):
    note = student.save_note("original wording about platypus")
    student.patch(f"/notes/{note['id']}", {"text": "new wording about axolotl"})
    assert student.search("platypus")["results"] == []
    assert ids(student.search("axolotl")) == [note["id"]]


# --- concepts and lessons (approved only) ----------------------------------------------------


def test_concepts_and_lesson_text_come_from_approved_content(student, content):
    found = student.search("chain rule")
    concept = next(r for r in found["results"] if r["type"] == "concept")
    assert concept["id"] == str(content.concept["chain"])
    assert concept["title"] == "Chain rule"
    assert concept["source"] == "Concept in Differentiation"
    assert concept["link"]["chapter_id"] == str(content.chapter["chain"])

    lesson = next(r for r in student.search("tangent")["results"] if r["type"] == "explanation")
    assert lesson["id"] == str(content.block[("slope", 1)])
    assert lesson["source"] == "From the lesson on Derivative as slope in Differentiation"
    assert lesson["link"]["block_id"] == str(content.block[("slope", 1)])
    assert "slope of the tangent line" in lesson["snippet"]


def test_draft_content_never_shows_up(student):
    assert student.search("zebra")["results"] == []
    assert student.search("hidden draft topic")["results"] == []


def test_chapter_overviews_are_not_lesson_text(student):
    assert student.search("chapter_overview")["results"] == []


def test_concept_name_matches_part_of_a_word(student, content):
    assert str(content.concept["velocity"]) in ids(student.search("veloc"))


# --- filters ------------------------------------------------------------------------------


def test_filters_by_subject_chapter_and_type(student, content):
    student.save_note("note about derivative slope", source_block_id=str(content.block[("slope", 1)]))
    student.save_note("note about velocity change", source_block_id=str(content.block[("velocity", 1)]))

    maths = student.search("derivative", subject="Maths")
    assert maths["results"] != []
    assert {r["link"]["chapter_id"] for r in maths["results"]} == {str(content.chapter["slope"])}

    chapter = student.search("change", chapter_id=str(content.chapter["velocity"]))
    assert chapter["results"] != []
    assert {r["link"]["chapter_id"] for r in chapter["results"]} == {str(content.chapter["velocity"])}

    only_notes = student.search("derivative", type="note")
    assert set(types(only_notes)) == {"note"}
    only_concepts = student.search("velocity", type="concept")
    assert set(types(only_concepts)) == {"concept"}
    only_lessons = student.search("velocity", type="explanation")
    assert set(types(only_lessons)) == {"explanation"}


def test_a_filter_for_an_unknown_chapter_finds_nothing(student):
    student.save_note("chain rule note")
    assert student.search("chain", chapter_id=str(uuid.uuid4()))["results"] == []


def test_a_note_with_no_concept_is_dropped_by_a_subject_filter(student):
    student.save_note("loose pangolin note")
    assert student.search("pangolin")["results"] != []
    assert student.search("pangolin", subject="Maths")["results"] == []


@pytest.mark.parametrize("params", [{"q": ""}, {"q": "x" * 201}, {"q": "ok", "type": "poem"}, {"q": "ok", "limit": 0},
                                    {"q": "ok", "limit": 51}, {}])
def test_bad_queries_are_rejected(student, params):
    assert student.get("/search", params=params).status_code == 422


def test_limit_caps_the_results(student):
    for n in range(4):
        student.save_note(f"capybara fact number {n}")
    assert len(student.search("capybara", limit=2)["results"]) == 2


# --- past mistakes (read only, own only) -----------------------------------------------------


def test_past_mistakes_are_found_from_the_students_own_attempts(student, other_student, owner_engine, content):
    seed_mistake(owner_engine, student.id, content, stem="Which gradient describes the steepness of y = x squared?",
                 belief="The derivative is the value of the function.", hypothesis="Confuses f(x) with f'(x)")
    found = student.search("steepness gradient")
    attempt = found["results"][0]
    assert attempt["type"] == "mistake"
    assert attempt["title"].startswith("Which gradient")
    assert re.fullmatch(r"From a question you got wrong in Differentiation, just now", attempt["source"])
    assert attempt["link"]["concept_id"] == str(content.concept["slope"])
    assert attempt["link"]["question_id"]

    belief = student.search("derivative value function")["results"]
    mix_up = next(r for r in belief if r["type"] == "mistake")
    assert mix_up["snippet"] == "Confuses f(x) with f'(x)"
    assert mix_up["source"] == "From a mix-up we noticed on Derivative as slope in Differentiation, just now"

    assert other_student.search("steepness gradient")["results"] == []
    assert other_student.search("derivative value function", type="mistake")["results"] == []


def test_mistakes_never_carry_an_answer(student, owner_engine, content):
    seed_mistake(owner_engine, student.id, content, stem="Pick the right limit definition quokka",
                 belief="b quokka", hypothesis="h quokka")
    body = student.get("/search", params={"q": "quokka"}).text
    for forbidden in ("correct", "option", "answer"):
        assert forbidden not in body.lower()


def test_each_question_shows_once_however_often_it_was_missed(student, owner_engine, content):
    seed_mistake(owner_engine, student.id, content, stem="Unique wombat question stem", belief="x", hypothesis="y", attempts=3)
    attempts = [r for r in student.search("wombat", type="mistake")["results"]]
    assert len(attempts) == 1


# --- the AI is not needed ----------------------------------------------------------------


def test_with_vectors_but_no_ai_it_says_it_is_keyword_only(student, owner_engine):
    note = student.save_note("kangaroo gradient note")
    put_vector(owner_engine, note["id"])  # this student has embedded notes, so search tries the AI and fails
    found = student.search("kangaroo")
    assert found["mode"] == "keyword_only"
    assert "keyword" in found["notice"].lower()
    assert ids(found) == [note["id"]]


def test_without_any_vectors_there_is_nothing_to_apologise_for(student):
    student.save_note("lemur note")
    found = student.search("lemur")
    assert (found["mode"], found["notice"]) == ("keyword_only", None)


def test_a_query_with_an_email_stays_on_keywords(student, owner_engine):
    note = student.save_note("contact sir about limits")
    put_vector(owner_engine, note["id"])
    found = student.search("limits sir@example.com")
    assert found["mode"] == "keyword_only"


def test_search_needs_sign_in_and_consent(client, make_token):
    assert client.get("/api/v1/search", params={"q": "x"}).status_code == 401
    headers = {"Authorization": f"Bearer {make_token('auth-no-consent-2')}"}
    assert client.get("/api/v1/search", params={"q": "x"}, headers=headers).status_code == 403
