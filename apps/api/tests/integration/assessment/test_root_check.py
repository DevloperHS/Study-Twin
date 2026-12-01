import uuid

from tests.integration.assessment.test_topic_test import all_wrong, play, start_test


def graph(world):
    """target -> p1 -> root, target -> p2. Every concept has a full approved question set."""
    ch = world.chapter()
    root, rq = world.full_concept("Root idea", ch)
    p1, q1 = world.full_concept("Middle idea", ch, prereqs=[root])
    p2, q2 = world.full_concept("Side idea", ch)
    target, tq = world.full_concept("Target idea", ch, prereqs=[p1, p2])
    return {"root": (root, rq), "p1": (p1, q1), "p2": (p2, q2), "target": (target, tq)}


def fail_twice(student, target, tq):
    run = start_test(student, [target]).json()
    play(student, run["id"], tq, all_wrong(tq))


def start_check(student, concept_id):
    return student.start("root-checks", {"concept_id": str(concept_id)})


def test_the_check_starts_only_after_two_wrong_tries(student, world):
    g = graph(world)
    target, tq = g["target"]
    early = start_check(student, target)
    assert early.status_code == 409 and early.json()["error"]["code"] == "not_failed_twice"
    assert start_check(student, uuid.uuid4()).status_code == 404
    fail_twice(student, target, tq)
    assert start_check(student, target).status_code == 201


def test_walk_serves_one_short_question_per_prerequisite_and_names_the_likely_root(student, world):
    g = graph(world)
    (target, tq), (p1, q1), (p2, q2), (root, rq) = g["target"], g["p1"], g["p2"], g["root"]
    fail_twice(student, target, tq)
    run = start_check(student, target).json()
    assert run["kind"] == "root_check" and run["status"] == "in_progress"
    assert run["progress"] == {"done": 0, "total": 2}
    assert {c["name"] for c in run["walk"]["pending"]} == {"Middle idea", "Side idea"}
    served = run["next_question"]
    assert served["kind"] == "mcq" and served["concept_id"] in {str(p1), str(p2)}

    mine = {str(p1): q1["A"], str(p2): q2["A"]}
    for _ in range(2):  # the middle idea fails, the side idea passes, in whichever order they are served
        q = student.run("root-checks", run["id"]).json()["next_question"]
        fails = q["concept_id"] == str(p1)
        r = student.answer("root-checks", run["id"], mine[q["concept_id"]],
                           mine[q["concept_id"]].wrong_answer() if fails else mine[q["concept_id"]].right_answer())
        assert r.json()["passed"] is (not fails) and r.json()["finished"] is False

    middle = student.run("root-checks", run["id"]).json()  # the failed prerequisite opened the next level
    assert middle["progress"] == {"done": 2, "total": 3}
    assert middle["next_question"]["concept_id"] == str(root)
    r = student.answer("root-checks", run["id"], rq["A"], rq["A"].wrong_answer())
    assert r.json()["finished"] is True
    done = student.run("root-checks", run["id"]).json()
    assert done["status"] == "finished" and done["next_question"] is None
    assert done["summary"]["complete"] is True
    assert done["summary"]["root"]["name"] == "Root idea"
    assert [c["name"] for c in done["summary"]["chain"]][-1] == "Root idea"
    assert "may come from" in done["summary"]["text"]
    assert done["walk"]["root"]["concept_id"] == str(root)


def test_a_chain_through_the_failing_branch_ends_at_the_deepest_failing_prerequisite(student, world):
    g = graph(world)
    (target, tq), (p1, q1), (p2, q2), (root, rq) = g["target"], g["p1"], g["p2"], g["root"]
    fail_twice(student, target, tq)
    run = start_check(student, target).json()
    by_concept = {str(p1): q1["A"], str(p2): q2["A"]}
    while True:
        view = student.run("root-checks", run["id"]).json()
        if view["status"] == "finished":
            break
        q = view["next_question"]
        mine = {**by_concept, str(root): rq["A"]}[q["concept_id"]]
        wrong = q["concept_id"] in (str(p1), str(root))
        student.answer("root-checks", run["id"], mine, mine.wrong_answer() if wrong else mine.right_answer())
    summary = view["summary"]
    assert summary["root"]["concept_id"] == str(root)
    assert [c["concept_id"] for c in summary["chain"]] == [str(target), str(p1), str(root)]
    choice = student.post(f"/diagnosis/root-cause/{target}/choose", {"choice": "fix_root_now"})
    assert choice.status_code == 200 and choice.json()["choice"] == "fix_root_now"


def test_all_prerequisites_passing_finds_no_gap_and_says_so(student, world):
    g = graph(world)
    (target, tq), (p1, q1), (p2, q2) = g["target"], g["p1"], g["p2"]
    fail_twice(student, target, tq)
    run = start_check(student, target).json()
    for _ in range(2):
        q = student.run("root-checks", run["id"]).json()["next_question"]
        mine = {str(p1): q1["A"], str(p2): q2["A"]}[q["concept_id"]]
        student.answer("root-checks", run["id"], mine, mine.right_answer())
    done = student.run("root-checks", run["id"]).json()
    assert done["status"] == "finished" and done["summary"]["root"] is None
    assert "did not find a gap" in done["summary"]["text"]


def test_a_prerequisite_without_any_approved_question_is_not_called_a_failure(student, world):
    ch = world.chapter()
    bare = world.concept("Bare idea", ch)
    target, tq = world.full_concept("Needs bare", ch, prereqs=[bare])
    fail_twice(student, target, tq)
    run = start_check(student, target).json()
    assert run["status"] == "finished" and run["summary"]["root"] is None and run["next_question"] is None


def test_root_check_answers_feed_the_learner_model_and_events(student, world):
    g = graph(world)
    (target, tq), (p1, q1), (p2, q2) = g["target"], g["p1"], g["p2"]
    fail_twice(student, target, tq)
    run = start_check(student, target).json()
    q = run["next_question"]
    mine = {str(p1): q1["A"], str(p2): q2["A"]}[q["concept_id"]]
    student.answer("root-checks", run["id"], mine, mine.wrong_answer(), "certain")
    status = student.get(f"/learner/concepts/{q['concept_id']}").json()
    assert status["evidence_count"] == 1 and status["wrong_count"] == 1
    events = [e for e in world.events(student.id, "question_answered") if e["details"]["kind"] == "root_check"]
    assert len(events) == 1 and events[0]["details"]["source"] == "assessment"
    assert world.events(student.id, "diagnostic_answered") == []


def test_resume_and_start_again_return_the_same_check(student, world, restart):
    g = graph(world)
    target, tq = g["target"]
    fail_twice(student, target, tq)
    run = start_check(student, target).json()
    revived = student.using(restart())
    again = start_check(revived, target)
    assert again.status_code == 200 and again.json()["id"] == run["id"]
    assert revived.run("root-checks", run["id"]).json()["next_question"]["id"] == run["next_question"]["id"]


def test_finished_check_is_returned_again_not_restarted(student, world):
    ch = world.chapter()
    bare = world.concept("Bare two", ch)
    target, tq = world.full_concept("Needs bare two", ch, prereqs=[bare])
    fail_twice(student, target, tq)
    first = start_check(student, target).json()
    again = start_check(student, target)
    assert again.status_code == 200 and again.json()["id"] == first["id"] and again.json()["status"] == "finished"


def test_a_pulled_check_question_counts_as_no_evidence_not_as_a_gap(student, world):
    g = graph(world)
    (target, tq), (p1, q1), (p2, q2) = g["target"], g["p1"], g["p2"]
    fail_twice(student, target, tq)
    run = start_check(student, target).json()
    world.pull(q2["A"].id)
    world.pull(q2["B"].id)
    world.pull(q2["C"].id)
    view = student.run("root-checks", run["id"]).json()
    assert any("left out" in n for n in view["notes"])
    assert view["next_question"]["concept_id"] == str(p1)
    assert {c["name"] for c in view["walk"]["pending"]} == {"Middle idea"}


def test_other_students_and_other_kinds_cannot_reach_the_check(student, other_student, world):
    g = graph(world)
    target, tq = g["target"]
    fail_twice(student, target, tq)
    run = start_check(student, target).json()
    assert other_student.run("root-checks", run["id"]).status_code == 404
    assert student.run("tests", run["id"]).status_code == 404
    assert start_check(other_student, target).status_code == 409  # they have not failed it


def test_start_route_needs_consent_and_a_token(client, no_consent_student):
    assert client.post("/api/v1/assessment/root-checks", json={}).status_code == 401
    r = no_consent_student.post("/assessment/root-checks", {})
    assert r.status_code == 403 and r.json()["error"]["code"] == "consent_required"
