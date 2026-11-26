import uuid

import pytest

SECRETS = ("secret explanation", "belief-", "option_beliefs", "correct", "numeric_key", "explanation", "purpose")


def start_test(student, concept_ids):
    return student.start("tests", {"concept_ids": [str(c) for c in concept_ids]})


def next_q(student, run_id):
    return student.run("tests", run_id).json()["next_question"]


def play(student, run_id, qs, selections, confidence="fairly_sure"):
    """Answer A, B, C in order. selections: purpose -> option ids."""
    out = []
    for p in "ABC":
        r = student.answer("tests", run_id, qs[p], selections[p], confidence)
        assert r.status_code == 200, r.text
        out.append(r.json())
    return out


def all_right(qs):
    return {p: qs[p].right_answer() for p in "ABC"}


def all_wrong(qs):
    return {p: qs[p].wrong_answer() for p in "ABC"}


def test_topic_test_serves_a_b_c_per_concept_in_order(student, world):
    ch = world.chapter()
    c1, q1 = world.full_concept("Easy", ch, difficulty=1)
    c2, q2 = world.full_concept("Hard", ch, difficulty=4)
    r = start_test(student, [c2, c1])
    assert r.status_code == 201, r.text
    run = r.json()
    assert run["kind"] == "topic_test" and run["progress"] == {"done": 0, "total": 6}
    seen = []
    for qs in (q1, q2):
        for p, kind, n in (("A", "mcq", 4), ("B", "msq", 5), ("C", "msq", 5)):
            q = next_q(student, run["id"])
            assert q["id"] == str(qs[p].id) and q["kind"] == kind and len(q["options"]) == n
            seen.append(q["id"])
            assert student.answer("tests", run["id"], qs[p], qs[p].right_answer()).status_code == 200
    assert len(set(seen)) == 6


def test_start_by_chapter_and_resume_the_open_test(student, world):
    ch = world.chapter()
    c1, _ = world.full_concept("One", ch)
    c2, _ = world.full_concept("Two", ch)
    first = student.start("tests", {"chapter_id": ch})
    assert first.status_code == 201 and {c["id"] for c in first.json()["concepts"]} == {str(c1), str(c2)}
    again = student.start("tests", {"chapter_id": ch})
    assert again.status_code == 200 and again.json()["id"] == first.json()["id"]
    by_ids = start_test(student, [c1, c2])  # the same concepts asked another way: still the open test
    assert by_ids.status_code == 200 and by_ids.json()["id"] == first.json()["id"]


def test_start_needs_exactly_one_way_to_choose_and_refuses_extras(student, world):
    ch = world.chapter()
    c1, _ = world.full_concept("One", ch)
    for body in ({}, {"chapter_id": ch, "concept_ids": [str(c1)]}, {"concept_ids": [str(c1)], "student_id": str(uuid.uuid4())}):
        assert student.start("tests", body).status_code == 422


def test_concepts_without_a_full_approved_set_are_left_out_and_listed(student, world):
    ch = world.chapter()
    good, _ = world.full_concept("Good", ch)
    partial = world.concept("Partial", ch)
    world.question(partial, "A")
    run = start_test(student, [good, partial]).json()
    assert run["progress"]["total"] == 3
    assert [s["id"] for s in run["skipped_concepts"]] == [str(partial)]
    only_partial = start_test(student, [partial])
    assert only_partial.status_code == 409 and only_partial.json()["error"]["code"] == "no_questions_available"
    assert start_test(student, [uuid.uuid4()]).status_code == 409


def test_draft_and_pulled_questions_are_never_served(student, world):
    ch = world.chapter()
    cid = world.concept("Mixed", ch)
    qs = {"A": world.question(cid, "A"), "B": world.question(cid, "B"), "C": world.question(cid, "C")}
    world.pull(qs["C"].id)
    assert start_test(student, [cid]).status_code == 409
    qs["C2"] = world.question(cid, "C", version=2)
    world.question(cid, "C", version=3, status="draft")
    run = start_test(student, [cid]).json()
    ids = []
    for p in ("A", "B", "C2"):
        ids.append(next_q(student, run["id"])["id"])
        assert student.answer("tests", run["id"], qs[p], qs[p].right_answer()).status_code == 200
    assert ids[2] == str(qs["C2"].id)


def test_next_question_and_every_response_before_submit_have_no_key_material(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Leak check", ch)
    r = start_test(student, [cid])
    run_id = r.json()["id"]
    texts = [r.text, student.run("tests", run_id).text]
    for p in "ABC":
        texts.append(student.run("tests", run_id).text)
        ans = student.answer("tests", run_id, qs[p], qs[p].wrong_answer())
        texts.append(ans.text)
    texts.append(student.run("tests", run_id).text)
    for text in texts[:-1]:
        for secret in SECRETS:
            assert secret not in text.lower(), (secret, text)
    q = student.run("tests", run_id).json()  # finished: no question left
    assert q["next_question"] is None


def test_msq_pass_at_exactly_point_six_and_bands(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Bands", ch)
    run = start_test(student, [cid]).json()
    a = student.answer("tests", run["id"], qs["A"], qs["A"].right_answer()).json()
    assert a == {"passed": True, "band": "passed", "finished": False, "progress": {"done": 1, "total": 3}}
    b = student.answer("tests", run["id"], qs["B"], qs["B"].one_slip()).json()  # one wrong decision: 0.6
    assert b["passed"] is True and b["band"] == "passed"
    c = student.answer("tests", run["id"], qs["C"], qs["C"].correct + qs["C"].wrong[:2]).json()  # two slips: 0.2
    assert c["passed"] is False and c["band"] == "almost" and c["finished"] is True
    assert set(c) == {"passed", "band", "finished", "progress"}


def test_attempt_is_stored_with_confidence_and_timing(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Stored", ch)
    run = start_test(student, [cid]).json()
    r = student.answer("tests", run["id"], qs["A"], qs["A"].wrong_answer(), "certain", response_ms=4200)
    assert r.status_code == 200
    row = world.scalar("SELECT concat(confidence, ':', response_ms, ':', is_correct) FROM attempts "
                       "WHERE student_id = :s AND question_id = :q", {"s": student.id, "q": qs["A"].id})
    assert row == "certain:4200:f"


def _belief(student, concept_name):
    items = student.get("/diagnosis").json()["wrong_beliefs"]
    return [i for i in items if i["concept_name"] == concept_name]


def test_wrong_option_creates_a_hypothesis_and_a_wrong_c_confirms_it(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Beliefs", ch)
    run = start_test(student, [cid]).json()
    play(student, run["id"], qs, {"A": qs["A"].wrong_answer(), "B": qs["B"].right_answer(),
                                  "C": qs["C"].wrong_answer()})
    items = {i["belief"]: i for i in _belief(student, "Beliefs")}
    a_belief = next(i for i in items.values() if i["status"] == "hypothesis")
    assert a_belief["evidence_count"] == 1 and a_belief["evidence"][0]["question_id"] == str(qs["A"].id)
    confirmed = [i for i in items.values() if i["status"] == "confirmed"]
    assert confirmed, "a wrong answer on question C confirms the belief"
    assert all(i["text"] and "may" in i["text"].lower() for i in items.values())


def test_a_later_pass_resolves_the_belief(student, world):
    ch = world.chapter()
    cid = world.concept("Resolve", ch)
    shared = "wrong-idea-shared"
    qa = world.question(cid, "A", beliefs={"b": shared, "c": shared, "d": shared})
    qb = world.question(cid, "B")
    qc = world.question(cid, "C")
    qs = {"A": qa, "B": qb, "C": qc}
    run = start_test(student, [cid]).json()
    play(student, run["id"], qs, {"A": qa.wrong_answer(), "B": qb.right_answer(), "C": qc.right_answer()})
    assert [b["status"] for b in _belief(student, "Resolve")] == ["hypothesis"]
    retake = start_test(student, [cid]).json()
    play(student, retake["id"], qs, all_right(qs))
    assert [b["status"] for b in _belief(student, "Resolve")] == ["resolved"]


def test_certain_and_wrong_is_stronger_evidence_than_guessing(make_student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Confidence", ch)
    confidence = {}
    for level in ("guessing", "certain"):
        s = make_student()
        run = start_test(s, [cid]).json()
        assert s.answer("tests", run["id"], qs["A"], qs["A"].wrong_answer(), level).status_code == 200
        confidence[level] = _belief(s, "Confidence")[0]["confidence"]
    assert confidence["certain"] > confidence["guessing"]


def test_submit_is_idempotent(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Idem", ch)
    run = start_test(student, [cid]).json()
    first = student.answer("tests", run["id"], qs["A"], qs["A"].wrong_answer(), "certain")
    retry = student.answer("tests", run["id"], qs["A"], qs["A"].wrong_answer(), "certain")
    assert retry.status_code == 200 and retry.json() == first.json()
    count = lambda sql: world.scalar(sql, {"s": student.id, "c": cid})  # noqa: E731
    assert count("SELECT count(*) FROM attempts a JOIN questions q ON q.id = a.question_id "
                 "WHERE a.student_id = :s AND q.concept_id = :c") == 1
    assert count("SELECT count(*) FROM learning_events WHERE student_id = :s AND concept_id = :c "
                 "AND type = 'question_answered'") == 1
    different = student.answer("tests", run["id"], qs["A"], qs["A"].right_answer())
    assert different.status_code == 409 and different.json()["error"]["code"] == "already_answered"


def test_events_say_where_they_came_from(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Events", ch)
    run = start_test(student, [cid]).json()
    play(student, run["id"], qs, all_right(qs), "certain")
    events = world.events(student.id, "question_answered")
    assert [e["details"]["purpose"] for e in events] == ["A", "B", "C"]
    assert all(e["details"]["source"] == "assessment" and e["details"]["kind"] == "topic_test"
               and e["details"]["passed"] is True and e["details"]["confidence"] == "certain" for e in events)
    assert world.events(student.id, "diagnostic_answered") == []
    # small, flat, no ids inside strings (a digit run in an id can look like a phone number to the event guard)
    assert all(set(e["details"]) == {"source", "kind", "purpose", "passed", "confidence"} for e in events)


def test_finish_after_the_last_answer_and_summary_wording(student, world):
    ch = world.chapter()
    good, gq = world.full_concept("Good one", ch, difficulty=1)
    weak, wq = world.full_concept("Weak one", ch, difficulty=2)
    run = start_test(student, [good, weak]).json()
    play(student, run["id"], gq, all_right(gq))
    early = student.finish("tests", run["id"])
    assert early.status_code == 409 and early.json()["error"]["code"] == "run_not_complete"
    play(student, run["id"], wq, all_wrong(wq))
    done = student.run("tests", run["id"]).json()
    assert done["status"] == "finished" and done["next_topic_open"] is True and done["next_question"] is None
    s = done["summary"]
    by_name = {c["name"]: c for c in s["concepts"]}
    assert by_name["Good one"]["passed"] is True and by_name["Weak one"]["passed"] is False
    assert by_name["Weak one"]["carried_forward"] is True
    assert [c["name"] for c in s["carried_forward"]] == ["Weak one"]
    assert "Based on 3 answers" in by_name["Weak one"]["text"]
    assert "returns as a short refresher" in by_name["Weak one"]["text"]
    assert s["next_topic_open"] is True
    assert "you do not understand" not in s["text"].lower()
    again = student.finish("tests", run["id"])
    assert again.status_code == 200 and again.json()["summary"] == s


def test_answering_a_finished_test_is_refused(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Done", ch)
    run = start_test(student, [cid]).json()
    play(student, run["id"], qs, all_right(qs))
    r = student.answer("tests", run["id"], qs["A"], qs["A"].wrong_answer())
    assert r.status_code == 409 and r.json()["error"]["code"] == "already_answered"


def test_topic_test_updates_the_learner_model_for_each_concept(student, world):
    ch = world.chapter()
    cid, qs = world.full_concept("Model", ch)
    run = start_test(student, [cid]).json()
    play(student, run["id"], qs, all_wrong(qs))
    status = student.get(f"/learner/concepts/{cid}").json()
    assert status["state"] == "shaky" and status["carried_forward"] is True
    assert status["evidence_count"] == 3 and status["provisional"] is False


def test_numeric_answers_are_checked_by_code_with_units(student, world):
    ch = world.chapter()
    cid = world.concept("Speed", ch)
    key = {"value": 12.5, "unit": "m/s", "tolerance": 0.01}
    qa = world.question(cid, "A", numeric_key=key)
    qb, qc = world.question(cid, "B"), world.question(cid, "C")
    run = start_test(student, [cid]).json()
    missing = student.answer("tests", run["id"], qa, qa.right_answer())
    assert missing.status_code == 422 and missing.json()["error"]["code"] == "numeric_answer_required"
    assert "12.5" not in missing.text
    unreadable = student.answer("tests", run["id"], qa, qa.right_answer(), numeric={"value": "twelve", "unit": "m/s"})
    assert unreadable.status_code == 422 and unreadable.json()["error"]["code"] == "invalid_numeric_answer"
    ok = student.answer("tests", run["id"], qa, qa.right_answer(), numeric={"value": "45", "unit": "km/h"})
    assert ok.json()["passed"] is True
    for q in (qb, qc):
        assert student.answer("tests", run["id"], q, q.right_answer()).status_code == 200
    # the right option with a wrong number is not a pass (second run, same question)
    run2 = start_test(student, [cid]).json()
    bad = student.answer("tests", run2["id"], qa, qa.right_answer(), numeric={"value": "-12.5", "unit": "m/s"})
    assert bad.json()["passed"] is False
    patterns = [m for m in student.get("/diagnosis").json()["number_mistakes"] if m["concept_name"] == "Speed"]
    assert patterns and patterns[0]["status"] == "hypothesis" and "sign" in patterns[0]["belief"]


def test_the_question_says_before_submit_that_a_number_is_needed_and_in_what_unit(student, world):
    ch = world.chapter()
    cid = world.concept("Speed flag", ch)
    qa = world.question(cid, "A", numeric_key={"value": 12.5, "unit": "m/s", "tolerance": 0.01})
    world.question(cid, "B"), world.question(cid, "C")
    run = start_test(student, [cid]).json()
    question = run["next_question"]
    assert question["numeric"] == {"unit": "m/s"}
    assert "12.5" not in str(run) and "tolerance" not in str(run)
    student.answer("tests", run["id"], qa, qa.right_answer(), numeric={"value": "12.5", "unit": "m/s"})
    assert student.get(f"/assessment/tests/{run['id']}").json()["next_question"]["numeric"] is None
    # a key without a unit: the flag asks for a number and no unit
    cid2 = world.concept("Count flag", ch)
    world.question(cid2, "A", numeric_key={"value": 4, "tolerance": 0.0})
    world.question(cid2, "B"), world.question(cid2, "C")
    run2 = start_test(student, [cid2]).json()
    assert run2["next_question"]["numeric"] == {"unit": None}


def test_a_question_without_a_numeric_key_has_no_numeric_flag(student, world):
    cid, _ = world.full_concept("Plain", world.chapter())
    run = start_test(student, [cid]).json()
    assert run["next_question"]["numeric"] is None


@pytest.mark.parametrize("route", ["tests"])
def test_start_route_needs_consent_and_a_token(client, no_consent_student, route):
    assert client.post(f"/api/v1/assessment/{route}", json={}).status_code == 401
    r = no_consent_student.post(f"/assessment/{route}", {})
    assert r.status_code == 403 and r.json()["error"]["code"] == "consent_required"
