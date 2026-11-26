from tests.integration.assessment.test_diagnostic import make_chapter
from tests.integration.assessment.test_topic_test import start_test


def test_a_pulled_question_in_an_open_test_is_replaced_by_the_next_approved_version(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Swap", ch)
    run = start_test(student, [cid]).json()
    assert student.answer("tests", run["id"], qs["A"], qs["A"].right_answer()).status_code == 200
    replacement = world.question(cid, "B", version=2)
    world.pull(qs["B"].id)

    view = student.run("tests", run["id"]).json()
    assert view["next_question"]["id"] == str(replacement.id)
    assert any("replaced" in n for n in view["notes"])
    assert view["progress"] == {"done": 1, "total": 3}
    old = student.answer("tests", run["id"], qs["B"], qs["B"].right_answer())
    assert old.status_code == 409 and old.json()["error"]["code"] == "not_next_question"
    for q in (replacement, qs["C"]):
        assert student.answer("tests", run["id"], q, q.right_answer()).status_code == 200
    assert student.run("tests", run["id"]).json()["status"] == "finished"


def test_a_pulled_question_with_no_replacement_is_skipped_with_a_note(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Drop", ch)
    run = start_test(student, [cid]).json()
    world.pull(qs["B"].id)
    # answering the first question also brings the run up to date
    assert student.answer("tests", run["id"], qs["A"], qs["A"].right_answer()).status_code == 200
    view = student.run("tests", run["id"]).json()
    assert view["next_question"]["id"] == str(qs["C"].id)
    assert any("left out" in n for n in view["notes"])
    assert view["progress"] == {"done": 2, "total": 3}
    assert student.answer("tests", run["id"], qs["C"], qs["C"].right_answer()).status_code == 200
    done = student.run("tests", run["id"]).json()
    assert done["status"] == "finished" and done["next_topic_open"] is True
    concept = done["summary"]["concepts"][0]
    assert concept["passed"] is False  # not every question of the set could be answered


def test_when_the_last_pending_question_is_pulled_the_run_finishes_on_the_next_read(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Last", ch)
    run = start_test(student, [cid]).json()
    for p in "AB":
        assert student.answer("tests", run["id"], qs[p], qs[p].right_answer()).status_code == 200
    world.pull(qs["C"].id)
    view = student.run("tests", run["id"]).json()
    assert view["status"] == "finished" and view["next_question"] is None and view["summary"]


def test_pulling_an_answered_question_does_not_break_finishing(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Answered then pulled", ch)
    run = start_test(student, [cid]).json()
    for p in "AB":
        assert student.answer("tests", run["id"], qs[p], qs[p].right_answer()).status_code == 200
    world.pull(qs["A"].id)
    last = student.answer("tests", run["id"], qs["C"], qs["C"].right_answer())
    assert last.status_code == 200 and last.json()["finished"] is True
    assert student.run("tests", run["id"]).json()["summary"]["next_topic_open"] is True


def test_a_pulled_question_never_appears_in_new_runs(student, other_student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Gone", ch)
    world.pull(qs["B"].id)
    assert start_test(student, [cid]).status_code == 409  # B has no approved version left
    again = world.question(cid, "B", version=2)
    run = start_test(other_student, [cid]).json()
    served = []
    for p, q in (("A", qs["A"]), ("B", again), ("C", qs["C"])):
        served.append(other_student.run("tests", run["id"]).json()["next_question"]["id"])
        other_student.answer("tests", run["id"], q, q.right_answer())
    assert str(qs["B"].id) not in served and str(again.id) in served


def test_a_pulled_diagnostic_question_is_replaced_too(student, world):
    late, prereqs, questions = make_chapter(world)
    run = student.start("diagnostics", {"chapter_id": late}).json()
    first = questions[prereqs[0]]["A"]
    spare = world.question(prereqs[0], "A", version=2)
    world.pull(first.id)
    view = student.run("diagnostics", run["id"]).json()
    assert view["next_question"]["id"] == str(spare.id)
    assert student.answer("diagnostics", run["id"], spare, spare.right_answer()).status_code == 200
