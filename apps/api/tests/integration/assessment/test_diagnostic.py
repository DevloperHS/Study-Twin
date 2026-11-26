import uuid

import pytest

SECRETS = ("secret explanation", "belief-", "option_beliefs", "correct", "numeric_key", "explanation")


def make_chapter(world, n_prereq=4):
    """A chapter whose concepts depend on prerequisites that live in an earlier chapter."""
    early, late = world.chapter(), world.chapter()
    prereqs, questions = [], {}
    for i in range(n_prereq):
        cid, qs = world.full_concept(f"Prereq {i}", early, difficulty=i + 1)
        prereqs.append(cid)
        questions[cid] = qs
    c1, q1 = world.full_concept("Topic one", late, prereqs=prereqs[:3])
    c2, q2 = world.full_concept("Topic two", late, prereqs=[prereqs[0], prereqs[1]])
    questions |= {c1: q1, c2: q2}
    return late, prereqs, questions


def start(student, late):
    return student.start("diagnostics", {"chapter_id": late})


def test_diagnostic_serves_three_questions_on_key_prerequisites(student, world):
    late, prereqs, questions = make_chapter(world)
    r = start(student, late)
    assert r.status_code == 201, r.text
    run = r.json()
    assert run["kind"] == "diagnostic" and run["status"] == "in_progress"
    assert run["progress"] == {"done": 0, "total": 3}
    # prereq 0 and 1 are depended on twice, prereq 2 once, prereq 3 never: the three most depended-on
    served = {c["id"] for c in run["concepts"]}
    assert served == {str(p) for p in prereqs[:3]}
    assert run["next_question"]["id"] == str(questions[prereqs[0]]["A"].id)


def test_diagnostic_without_outside_prerequisites_uses_the_chapters_own_easiest_concepts(student, world):
    ch = world.chapter()
    ids = [world.full_concept(f"Own {i}", ch, difficulty=i + 1)[0] for i in range(5)]
    run = start(student, ch).json()
    assert {c["id"] for c in run["concepts"]} == {str(i) for i in ids[:3]}


def test_unknown_chapter_and_chapter_without_questions(student, world):
    assert start(student, "No such chapter").status_code == 404
    ch = world.chapter()
    world.concept("Empty", ch)
    r = start(student, ch)
    assert r.status_code == 409 and r.json()["error"]["code"] == "no_questions_available"


def test_starting_again_resumes_the_open_diagnostic(student, world):
    late, *_ = make_chapter(world)
    first = start(student, late)
    second = start(student, late)
    assert second.status_code == 200 and second.json()["id"] == first.json()["id"]


def test_question_payload_holds_no_key_material(student, world):
    late, _, _ = make_chapter(world)
    r = start(student, late)
    run_id = r.json()["id"]
    for text in (r.text, student.run("diagnostics", run_id).text):
        for secret in SECRETS:
            assert secret not in text.lower()
        assert '"purpose"' not in text
    q = r.json()["next_question"]
    assert set(q) == {"id", "concept_id", "concept_name", "kind", "stem", "options", "position", "numeric"}
    assert all(set(o) == {"id", "text"} for o in q["options"])
    assert q["kind"] == "mcq" and len(q["options"]) == 4


def test_answer_response_is_only_the_verdict(student, world):
    late, prereqs, questions = make_chapter(world)
    run = start(student, late).json()
    q = questions[prereqs[0]]["A"]
    r = student.answer("diagnostics", run["id"], q, q.right_answer(), "certain")
    assert r.status_code == 200, r.text
    assert r.json() == {"passed": True, "band": "passed", "finished": False,
                        "progress": {"done": 1, "total": 3}}
    for secret in SECRETS:
        assert secret not in r.text.lower()


def test_full_diagnostic_is_provisional_and_writes_events_and_attempts(student, world, app_engine):
    late, prereqs, questions = make_chapter(world)
    run = start(student, late).json()
    answers = [questions[prereqs[0]]["A"].right_answer(), questions[prereqs[1]]["A"].wrong_answer(),
               questions[prereqs[2]]["A"].right_answer()]
    for p, sel in zip(prereqs[:3], answers):
        assert student.answer("diagnostics", run["id"], questions[p]["A"], sel).status_code == 200
    done = student.run("diagnostics", run["id"]).json()
    assert done["status"] == "finished" and done["next_question"] is None
    summary = done["summary"]
    assert summary["provisional"] is True and "first guess" in summary["text"].lower()
    assert len(summary["concepts"]) == 3 and summary["not_known"] == []
    mapped = {c["concept_id"]: c for c in student.get(f"/learner/map?chapter_id={world.scalar('SELECT chapter FROM concepts WHERE id = :i', {'i': prereqs[0]})}").json()["concepts"]}
    assert mapped[str(prereqs[0])]["provisional"] is True
    events = world.events(student.id, "diagnostic_answered")
    assert len(events) == 3 and all(e["details"]["source"] == "assessment" for e in events)
    assert [e["details"]["passed"] for e in events] == [True, False, True]
    assert world.events(student.id, "question_answered") == []


def test_skipping_is_allowed_and_the_app_says_what_it_does_not_know(student, world):
    late, prereqs, questions = make_chapter(world)
    run = start(student, late).json()
    q0, q1, q2 = (questions[p]["A"] for p in prereqs[:3])
    assert student.answer("diagnostics", run["id"], q0, q0.right_answer()).status_code == 200
    skip = student.post(f"/assessment/diagnostics/{run['id']}/skip", {"question_id": str(q1.id)})
    assert skip.status_code == 200 and skip.json() == {"finished": False, "progress": {"done": 2, "total": 3}}
    skip = student.post(f"/assessment/diagnostics/{run['id']}/skip", {"question_id": str(q2.id)})
    assert skip.json()["finished"] is True
    summary = student.run("diagnostics", run["id"]).json()["summary"]
    unknown = {n["concept_id"] for n in summary["not_known"]}
    assert unknown == {str(prereqs[1]), str(prereqs[2])}
    assert all("does not know" in n["text"] for n in summary["not_known"])
    skipped_events = [e for e in world.events(student.id, "diagnostic_answered") if e["details"].get("skipped")]
    assert len(skipped_events) == 2


def test_cannot_skip_ahead_or_answer_twice(student, world):
    late, prereqs, questions = make_chapter(world)
    run = start(student, late).json()
    q0, q1 = questions[prereqs[0]]["A"], questions[prereqs[1]]["A"]
    ahead = student.answer("diagnostics", run["id"], q1, q1.right_answer())
    assert ahead.status_code == 409 and ahead.json()["error"]["code"] == "not_next_question"
    assert student.answer("diagnostics", run["id"], q0, q0.right_answer()).status_code == 200
    again = student.answer("diagnostics", run["id"], q0, q0.wrong_answer())
    assert again.status_code == 409 and again.json()["error"]["code"] == "already_answered"


def test_bad_selection_is_refused_without_hints_about_the_key(student, world):
    late, prereqs, questions = make_chapter(world)
    run = start(student, late).json()
    q0 = questions[prereqs[0]]["A"]
    for selected in ([], ["a", "b"], ["zzz"]):
        r = student.answer("diagnostics", run["id"], q0, selected)
        assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_selection"
        for secret in SECRETS:
            assert secret not in r.text.lower()
    bad_conf = student.answer("diagnostics", run["id"], q0, ["a"], "very")
    assert bad_conf.status_code == 422
    assert student.run("diagnostics", run["id"]).json()["progress"]["done"] == 0


def test_a_diagnostic_run_is_not_reachable_as_a_test(student, world):
    late, *_ = make_chapter(world)
    run = start(student, late).json()
    assert student.run("tests", run["id"]).status_code == 404
    assert student.run("diagnostics", str(uuid.uuid4())).status_code == 404


@pytest.mark.parametrize("path", ["/assessment/diagnostics"])
def test_routes_need_consent_and_a_token(client, no_consent_student, path):
    assert client.post(f"/api/v1{path}", json={}).status_code == 401
    r = no_consent_student.post(path, {})
    assert r.status_code == 403 and r.json()["error"]["code"] == "consent_required"
