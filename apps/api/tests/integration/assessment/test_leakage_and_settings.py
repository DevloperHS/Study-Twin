import re
import uuid

from tests.integration.assessment.test_diagnostic import make_chapter
from tests.integration.assessment.test_root_check import fail_twice, graph, start_check
from tests.integration.assessment.test_topic_test import play, start_test

FORBIDDEN = ("correct", "answer_key", "option_beliefs", "numeric_key", "explanation", "secret", "belief",
             "known_factors", "right_count", "number_right", "how_many", "purpose")


class Recorder:
    """Wraps a student and keeps the raw text of every response it sees."""

    def __init__(self, student):
        self.student, self.texts = student, []

    def __getattr__(self, name):
        target = getattr(self.student, name)
        if not callable(target):
            return target

        def call(*a, **kw):
            r = target(*a, **kw)
            self.texts.append(r.text)
            return r
        return call


def assert_clean(texts):
    for text in texts:
        low = text.lower()
        for word in FORBIDDEN:
            assert word not in low, (word, text)


def test_no_route_leaks_key_material_in_a_full_session_including_errors(student, world):
    rec = Recorder(student)
    # diagnostic
    late, prereqs, questions = make_chapter(world)
    run = rec.start("diagnostics", {"chapter_id": late}).json()
    q0, q1, q2 = (questions[p]["A"] for p in prereqs[:3])
    rec.answer("diagnostics", run["id"], q0, ["a", "b"])                  # bad shape
    rec.answer("diagnostics", run["id"], q1, q1.right_answer())           # skip ahead
    rec.answer("diagnostics", run["id"], q0, q0.wrong_answer(), "certain")
    rec.post(f"/assessment/diagnostics/{run['id']}/skip", {"question_id": str(q1.id)})
    rec.answer("diagnostics", run["id"], q2, q2.right_answer())
    rec.run("diagnostics", run["id"])
    rec.finish("diagnostics", run["id"])
    # topic test with a numeric question
    ch = world.chapter()
    cid = world.concept("Numbers", ch)
    qa = world.question(cid, "A", numeric_key={"value": 3.0, "unit": "m", "tolerance": 0.01})
    qb, qc = world.question(cid, "B"), world.question(cid, "C")
    t = rec.start("tests", {"concept_ids": [str(cid)]}).json()
    rec.answer("tests", t["id"], qa, qa.right_answer())                                    # numeric required
    rec.answer("tests", t["id"], qa, qa.right_answer(), numeric={"value": "abc", "unit": "m"})
    rec.answer("tests", t["id"], qa, qa.wrong_answer(), numeric={"value": "3", "unit": "m"})
    rec.finish("tests", t["id"])                                                           # not complete
    for q in (qb, qc):
        rec.answer("tests", t["id"], q, q.one_slip())
    rec.run("tests", t["id"])
    rec.answer("tests", t["id"], qa, qa.wrong_answer(), numeric={"value": "3", "unit": "m"})  # replay
    rec.answer("tests", t["id"], qa, qa.right_answer(), numeric={"value": "3", "unit": "m"})  # re-answer
    # root check
    g = graph(world)
    target, tq = g["target"]
    fail_twice(rec.student, target, tq)
    rc = rec.post("/assessment/root-checks", {"concept_id": str(target)}).json()
    rec.run("root-checks", rc["id"])
    rec.post("/assessment/root-checks", {"concept_id": str(uuid.uuid4())})
    rec.run("tests", str(uuid.uuid4()))
    rec.get("/assessment/runs/in-progress")
    assert len(rec.texts) > 20
    assert_clean(rec.texts)


def test_identical_bad_requests_get_identical_answers_whatever_the_key(student, world):
    ch = world.chapter()
    messages = []
    for correct in (["a"], ["c"]):  # two concepts whose A questions have different keys
        cid = world.concept("Same errors", ch)
        q = world.question(cid, "A", correct=correct)
        world.question(cid, "B")
        world.question(cid, "C")
        run = student.start("tests", {"concept_ids": [str(cid)]}).json()
        r = student.answer("tests", run["id"], q, ["zzz"])
        messages.append((r.status_code, r.json()["error"]["code"], r.json()["error"]["message"]))
    assert messages[0] == messages[1] and messages[0][0] == 422


def test_right_and_one_slip_look_the_same_so_the_count_of_right_options_is_hidden(make_student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Hidden count", ch)
    seen = {}
    for label, pick in (("full", qs["B"].right_answer()), ("one slip", qs["B"].one_slip())):
        s = make_student()
        run = s.start("tests", {"concept_ids": [str(cid)]}).json()
        s.answer("tests", run["id"], qs["A"], qs["A"].right_answer())
        seen[label] = s.answer("tests", run["id"], qs["B"], pick).json()
    assert seen["full"] == seen["one slip"]
    assert seen["full"]["band"] == "passed"


def test_failing_answers_with_different_numbers_of_wrong_decisions_look_the_same(make_student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Same fail", ch)
    seen = []
    for pick in (qs["B"].correct + qs["B"].wrong[:2], qs["B"].wrong, []):  # 2 wrong, 5 wrong, 3 wrong decisions
        s = make_student()
        run = s.start("tests", {"concept_ids": [str(cid)]}).json()
        s.answer("tests", run["id"], qs["A"], qs["A"].right_answer())
        seen.append(s.answer("tests", run["id"], qs["B"], pick).json())
    assert [s["passed"] for s in seen] == [False] * 3
    assert {s["band"] for s in seen} <= {"almost", "not_yet"}  # a coarse band by design, never a count
    shapes = [{k: v for k, v in s.items() if k != "band"} for s in seen]
    assert shapes[0] == shapes[1] == shapes[2]


def test_the_answer_shape_is_the_same_for_right_and_wrong(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Shape", ch)
    run = student.start("tests", {"concept_ids": [str(cid)]}).json()
    right = student.answer("tests", run["id"], qs["A"], qs["A"].right_answer()).json()
    wrong = student.answer("tests", run["id"], qs["B"], qs["B"].wrong_answer()).json()
    assert set(right) == set(wrong) == {"passed", "band", "finished", "progress"}


def test_the_effective_question_frequency_is_in_every_run_payload(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Frequency", ch)
    run = student.start("tests", {"concept_ids": [str(cid)]}).json()
    assert run["question_frequency"] == "after_each_topic"
    assert student.put("/preferences", {"question_frequency": "after_few_lines"}).status_code == 200
    assert student.run("tests", run["id"]).json()["question_frequency"] == "after_few_lines"


def test_with_questions_off_the_payload_says_off_but_the_required_topic_test_still_works(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Off", ch)
    assert student.put("/preferences", {"question_frequency": "off"}).json()["question_frequency"] == "off"
    run = student.start("tests", {"concept_ids": [str(cid)]}).json()
    assert run["question_frequency"] == "off"
    play(student, run["id"], qs, {p: qs[p].right_answer() for p in "ABC"})
    done = student.run("tests", run["id"]).json()
    assert done["status"] == "finished" and done["next_topic_open"] is True
    diag = student.start("diagnostics", {"chapter_id": ch}).json()
    assert diag["question_frequency"] == "off"


def test_the_only_answer_routes_belong_to_runs_so_nothing_accepts_an_inline_answer(client):
    expected = {
        ("POST", "/api/v1/assessment/diagnostics"), ("POST", "/api/v1/assessment/tests"),
        ("POST", "/api/v1/assessment/root-checks"), ("GET", "/api/v1/assessment/runs/in-progress"),
        ("POST", "/api/v1/assessment/diagnostics/{run_id}/skip"),
        *{(m, f"/api/v1/assessment/{k}/{{run_id}}{suffix}")
          for k in ("diagnostics", "tests", "root-checks")
          for m, suffix in (("GET", ""), ("POST", "/answers"), ("POST", "/finish"))},
    }
    paths = client.get("/openapi.json").json()["paths"]
    found = {(m.upper(), p) for p, ops in paths.items() if p.startswith("/api/v1/assessment") for m in ops}
    assert found == expected
    assert not [p for _, p in found if re.search(r"inline|quick|inline-answer", p)]


def test_every_assessment_route_rejects_a_student_id_in_the_body(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("No ids", ch)
    other = str(uuid.uuid4())
    assert student.post("/assessment/diagnostics", {"chapter_id": ch, "student_id": other}).status_code == 422
    run = student.start("tests", {"concept_ids": [str(cid)]}).json()
    body = {"question_id": str(qs["A"].id), "selected": ["a"], "confidence": "certain", "student_id": other}
    assert student.post(f"/assessment/tests/{run['id']}/answers", body).status_code == 422
    assert student.post("/assessment/root-checks", {"concept_id": str(cid), "student_id": other}).status_code == 422
