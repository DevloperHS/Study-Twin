"""The Chain Rule loop at HTTP level (PRD 4.10): diagnostic, failed topic test, finish, next topic, refresher,
diagnosis. Every step is a real request."""


def _play(student, kind, run_id, selections, confidence="fairly_sure"):
    """Answer the open run to the end; selections: question id -> option ids."""
    while (q := student.run(kind, run_id).json()["next_question"]) is not None:
        r = student.post(f"/assessment/{kind}/{run_id}/answers",
                         {"question_id": q["id"], "selected": selections[q["id"]], "confidence": confidence})
        assert r.status_code == 200, r.text


def test_chain_rule_failed_test_opens_the_next_topic_and_comes_back_as_a_refresher(student, world):
    differentiation, applications = "Differentiation " + world.chapter(), "Applications " + world.chapter()
    power, power_q = world.full_concept("Power Rule", differentiation, difficulty=2)
    chain, chain_q = world.full_concept("Chain Rule", differentiation, difficulty=4)
    application, app_q = world.full_concept("Application of Derivatives", applications, prereqs=[chain, power])
    world.block(chain, "worked_example", "Differentiate sin(3x): outer cos, inner 3.")

    # 1. Diagnostic on the next chapter: its prerequisites are asked, one question each.
    diag = student.start("diagnostics", {"chapter_id": applications})
    assert diag.status_code == 201, diag.text
    diag_run = diag.json()
    picks = {str(chain_q["A"].id): chain_q["A"].wrong_answer(), str(power_q["A"].id): power_q["A"].right_answer(),
             str(app_q["A"].id): app_q["A"].right_answer()}
    _play(student, "diagnostics", diag_run["id"], picks, confidence="certain")
    done = student.run("diagnostics", diag_run["id"]).json()
    assert done["status"] == "finished" and done["summary"]["provisional"] is True

    # 2. Topic test on Differentiation: the Chain Rule fails, the Power Rule passes.
    test = student.start("tests", {"chapter_id": differentiation}).json()
    assert test["progress"]["total"] == 6
    picks = {str(q.id): q.wrong_answer() for q in chain_q.values()}
    picks |= {str(q.id): q.right_answer() for q in power_q.values()}
    _play(student, "tests", test["id"], picks, confidence="certain")

    # 3. Finish: the test is failed but the next topic opens and the Chain Rule is carried forward.
    finished = student.finish("tests", test["id"])
    assert finished.status_code == 200, finished.text
    body = finished.json()
    assert body["status"] == "finished" and body["next_topic_open"] is True
    by_name = {c["name"]: c for c in body["summary"]["concepts"]}
    assert by_name["Chain Rule"]["passed"] is False and by_name["Chain Rule"]["carried_forward"] is True
    assert by_name["Power Rule"]["passed"] is True
    assert [c["name"] for c in body["summary"]["carried_forward"]] == ["Chain Rule"]

    # 4. Opening the next topic shows the Chain Rule refresher with the evidence-based reason.
    session_id = world.session(student.id)
    r = student.get(f"/revision/refreshers?concept_id={application}&session_id={session_id}")
    assert r.status_code == 200, r.text
    (refresher,) = r.json()["refreshers"]
    assert refresher["concept_id"] == str(chain) and refresher["kind"] == "worked_example"
    assert refresher["reason"].startswith(f"Chain Rule was shaky in {differentiation} (")
    assert refresher["reason"].endswith("You need it here.")

    # 5. The diagnosis holds the belief hypothesis with its evidence, worded as a possibility.
    diagnosis = student.get("/diagnosis").json()
    beliefs = [b for b in diagnosis["wrong_beliefs"] if b["concept_id"] == str(chain)]
    assert beliefs and all(b["evidence_count"] >= 1 and b["evidence"] for b in beliefs)
    assert {b["status"] for b in beliefs} <= {"hypothesis", "confirmed"}
    assert all("may" in b["text"].lower() for b in beliefs)
    assert any(w["concept_id"] == str(chain) and w["evidence"] for w in diagnosis["weak_concepts"])
