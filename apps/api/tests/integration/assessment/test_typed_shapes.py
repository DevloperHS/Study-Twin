"""The run response is typed in OpenAPI: a summary that is one of three kinds, and the walk of a root check."""

from tests.integration.assessment.test_diagnostic import make_chapter
from tests.integration.assessment.test_root_check import fail_twice, graph, start_check
from tests.integration.assessment.test_topic_test import all_right, play, start_test


def run_schema(client) -> dict:
    return client.get("/openapi.json").json()["components"]["schemas"]["RunOut"]["properties"]


def non_null(prop: dict) -> dict:
    return next(p for p in prop["anyOf"] if p.get("type") != "null")


def test_openapi_types_the_summary_as_a_union_of_three_kinds_and_the_walk_as_a_walk_view(client):
    props = run_schema(client)
    summary = non_null(props["summary"])
    assert summary["discriminator"]["propertyName"] == "kind"
    assert sorted(summary["discriminator"]["mapping"]) == ["diagnostic", "root_check", "topic_test"]
    assert non_null(props["walk"])["$ref"].endswith("/WalkView")


def test_a_finished_topic_test_summary_names_its_kind_and_keeps_its_fields(student, world):
    cid, qs = world.full_concept("Typed", world.chapter())
    run = start_test(student, [cid]).json()
    play(student, run["id"], qs, all_right(qs))
    summary = student.get(f"/assessment/tests/{run['id']}").json()["summary"]
    assert summary["kind"] == "topic_test"
    assert set(summary) >= {"text", "concepts", "carried_forward", "next_topic_open"}


def test_a_finished_diagnostic_summary_names_its_kind(student, world):
    late, prereqs, questions = make_chapter(world)
    run = student.start("diagnostics", {"chapter_id": late}).json()
    for p in prereqs[:3]:
        q = questions[p]["A"]
        student.answer("diagnostics", run["id"], q, q.right_answer())
    summary = student.run("diagnostics", run["id"]).json()["summary"]
    assert summary["kind"] == "diagnostic" and summary["provisional"] is True


def test_a_root_check_has_a_typed_walk_and_a_summary_of_its_kind(student, world):
    target, tq = graph(world)["target"]
    fail_twice(student, target, tq)
    run = start_check(student, target).json()
    assert run["summary"] is None and run["walk"]["concept_id"] == str(target)
    assert set(run["walk"]) >= {"walk_id", "complete", "chain", "pending", "message"}


def finish_test_on(student, concept_id, qs):
    run = start_test(student, [concept_id]).json()
    play(student, run["id"], qs, all_right(qs))
    return student.get(f"/assessment/tests/{run['id']}").json()["summary"]


def two_chapters(world):
    """Chapter one has a basic topic and one that builds on it; chapter two builds on chapter one."""
    one, two = world.chapter(), world.chapter()
    basic, q_basic = world.full_concept("Basic", one)
    later, q_later = world.full_concept("Later", one, prereqs=[basic], difficulty=4)
    next_chapter_first, q_next = world.full_concept("Next chapter first", two, prereqs=[later])
    world.chapter_overview(basic, one, "Chapter one")
    world.chapter_overview(next_chapter_first, two, "Chapter two")
    return (basic, q_basic), (later, q_later), (next_chapter_first, q_next)


def test_the_summary_names_the_next_topic_in_the_chapter(student, world):
    (basic, q_basic), (later, _), _ = two_chapters(world)
    summary = finish_test_on(student, basic, q_basic)
    assert summary["next_topic"] == {"concept_id": str(later), "name": "Later"}


def test_the_last_topic_of_a_chapter_points_at_the_first_topic_of_the_chapter_it_leads_to(student, world):
    _, (later, q_later), (first_of_next, _) = two_chapters(world)
    summary = finish_test_on(student, later, q_later)
    assert summary["next_topic"] == {"concept_id": str(first_of_next), "name": "Next chapter first"}


def test_the_end_of_the_line_has_no_next_topic_and_a_failed_test_still_has_one(student, world):
    _, _, (last, q_last) = two_chapters(world)
    assert finish_test_on(student, last, q_last)["next_topic"] is None
    (basic, q_basic), (later, _), _ = two_chapters(world)
    run = start_test(student, [basic]).json()
    play(student, run["id"], q_basic, {p: q.wrong_answer() for p, q in q_basic.items()})
    summary = student.get(f"/assessment/tests/{run['id']}").json()["summary"]
    assert summary["next_topic_open"] is True and summary["next_topic"]["concept_id"] == str(later)
