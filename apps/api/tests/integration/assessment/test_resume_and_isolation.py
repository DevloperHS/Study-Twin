import uuid
from concurrent.futures import ThreadPoolExecutor

from tests.integration.assessment.test_topic_test import play, start_test


def test_resume_after_a_restart_continues_at_the_next_unanswered_question(student, world, restart):
    ch = world.chapter()
    cid, qs = world.full_concept("Resume", ch)
    run = start_test(student, [cid]).json()
    assert student.answer("tests", run["id"], qs["A"], qs["A"].right_answer()).status_code == 200

    revived = student.using(restart())  # a new app, a new engine pool, the same token
    listing = revived.get("/assessment/runs/in-progress").json()["runs"]
    mine = next(r for r in listing if r["id"] == run["id"])
    assert mine["kind"] == "topic_test" and mine["progress"] == {"done": 1, "total": 3}
    again = revived.run("tests", run["id"]).json()
    assert again["next_question"]["id"] == str(qs["B"].id)
    assert again["progress"] == {"done": 1, "total": 3}
    for p in "BC":
        assert revived.answer("tests", run["id"], qs[p], qs[p].right_answer()).status_code == 200
    assert revived.run("tests", run["id"]).json()["status"] == "finished"
    assert run["id"] not in [r["id"] for r in revived.get("/assessment/runs/in-progress").json()["runs"]]


def test_starting_again_after_a_restart_resumes_instead_of_duplicating(student, world, restart):
    ch = world.chapter()
    cid, qs = world.full_concept("Resume start", ch)
    run = start_test(student, [cid]).json()
    revived = student.using(restart())
    again = revived.start("tests", {"concept_ids": [str(cid)]})
    assert again.status_code == 200 and again.json()["id"] == run["id"]


def test_cannot_skip_ahead_or_use_a_foreign_question(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Order", ch)
    other, oq = world.full_concept("Elsewhere", ch)
    run = start_test(student, [cid]).json()
    for q in (qs["C"], qs["B"], oq["A"]):
        r = student.answer("tests", run["id"], q, q.right_answer())
        assert r.status_code == 409 and r.json()["error"]["code"] == "not_next_question"
    assert student.run("tests", run["id"]).json()["progress"]["done"] == 0


def test_a_test_cannot_be_skipped(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("No skip", ch)
    run = start_test(student, [cid]).json()
    r = student.post(f"/assessment/tests/{run['id']}/skip", {"question_id": str(qs["A"].id)})
    assert r.status_code in (404, 405)
    assert student.run("tests", run["id"]).json()["progress"]["done"] == 0


def test_another_students_run_is_invisible_and_untouchable(student, other_student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Private", ch)
    run = start_test(student, [cid]).json()
    for r in (other_student.run("tests", run["id"]),
              other_student.answer("tests", run["id"], qs["A"], qs["A"].right_answer()),
              other_student.finish("tests", run["id"])):
        assert r.status_code == 404 and r.json()["error"]["code"] == "run_not_found"
    assert other_student.get("/assessment/runs/in-progress").json() == {"runs": []}
    assert world.scalar("SELECT count(*) FROM attempts WHERE student_id = :s", {"s": other_student.id}) == 0
    assert student.run("tests", run["id"]).json()["progress"]["done"] == 0
    own = start_test(other_student, [cid])  # the other student gets their own run for the same topic
    assert own.status_code == 201 and own.json()["id"] != run["id"]


def test_unknown_run_ids_and_malformed_ids(student):
    assert student.run("tests", str(uuid.uuid4())).status_code == 404
    assert student.run("tests", "not-a-uuid").status_code == 422


def test_the_same_answer_sent_many_times_at_once_is_graded_once(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Race", ch)
    run = start_test(student, [cid]).json()
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(lambda _: student.answer("tests", run["id"], qs["A"], qs["A"].right_answer()),
                                range(8)))
    assert [r.status_code for r in results] == [200] * 8
    assert len({r.text for r in results}) == 1
    assert world.scalar("SELECT count(*) FROM attempts WHERE student_id = :s", {"s": student.id}) == 1
    assert world.scalar("SELECT count(*) FROM learning_events WHERE student_id = :s AND type = 'question_answered'",
                        {"s": student.id}) == 1


def test_different_answers_sent_at_once_let_exactly_one_win(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Race two", ch)
    run = start_test(student, [cid]).json()
    q = qs["A"]
    picks = [["a"], ["b"], ["c"], ["d"], ["a"], ["b"]]
    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(lambda sel: student.answer("tests", run["id"], q, sel), picks))
    winners = {tuple(p) for p, r in zip(picks, results, strict=True) if r.status_code == 200}
    assert len(winners) == 1
    assert all(r.status_code in (200, 409) for r in results)
    assert world.scalar("SELECT count(*) FROM attempts WHERE student_id = :s", {"s": student.id}) == 1
