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
