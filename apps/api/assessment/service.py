"""Start, read, answer, skip and finish a run. The server decides everything; the client only asks.

Every function takes an open `student_session` (the caller owns the transaction) and the student id from
the token. The answer key is read in `answer` only, through `db.grading.get_answer_key`.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from assessment import grading, nexttopic, numeric, planning, rootcheck, store, summary
from assessment.schemas import (
    AnswerIn,
    AnswerOut,
    ConceptRef,
    DiagnosticStartIn,
    NumericFlag,
    Progress,
    QuestionOut,
    RootCheckStartIn,
    RunOut,
    SkipIn,
    SkippedConcept,
    SkipOut,
    TestStartIn,
)
from assessment.store import Item, Run
from common.errors import ApiError
from core.schemas import AttemptResult, Confidence
from db.content import get_approved_question
from db.grading import AnswerKeyView, get_answer_key
from db.models import Concept
from events_audit.events import DiagnosticAnswered, QuestionAnswered
from events_audit.store import record_event
from learner_model.read import concept_status
from learner_model.schemas import AttemptIn
from learner_model.service import apply_diagnostic, apply_topic_test, record_attempt, refresh_concept
from misconception import walk
from misconception.beliefs import check_number_mistake, record_belief_pass, record_wrong_option
from misconception.schemas import WalkView
from search import struggle

CONTEXT = {"diagnostic": "diagnostic", "topic_test": "topic_test", "root_check": "review"}

WITHDRAWN_REPLACED = "A question was withdrawn after a report and replaced by another on the same idea."
WITHDRAWN_DROPPED = "A question was withdrawn after a report and was left out of this run."


# ---- reading -------------------------------------------------------------------------------------------

def _load(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, kind: str) -> Run:
    """The student's own run, locked for this transaction. Another student's run looks like no run."""
    run = store.get_run(session, student_id, run_id, lock=True)
    if run is None or run.kind != kind:
        raise ApiError(404, "run_not_found", "That quiz does not exist.")
    return run


def _names(session: Session, ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    return dict(session.execute(select(Concept.id, Concept.name).where(Concept.id.in_(ids))).all()) if ids else {}


def _progress(items: list[Item]) -> Progress:
    return Progress(done=sum(i.status != "pending" for i in items), total=len(items))


def _refresh_pending(session: Session, student_id: uuid.UUID, run: Run,
                     items: list[Item]) -> tuple[list[Item], list[Item]]:
    """Pulled questions disappear from open runs: replace one with another version, or leave it out.
    Returns the current items and the ones just left out."""
    held = {i.question_id for i in items}
    dropped: list[Item] = []
    for item in items:
        if item.status != "pending" or get_approved_question(session, item.question_id) is not None:
            continue
        replacement = planning.replacement_for(session, item.concept_id, item.purpose, held)
        if replacement:
            store.replace_question(session, student_id, run.id, item.position, replacement.id, WITHDRAWN_REPLACED)
            held.add(replacement.id)
        else:
            store.skip_item(session, student_id, run.id, item.position, WITHDRAWN_DROPPED)
            dropped.append(item)
    changed = len(held) != len(items) or bool(dropped)
    return (store.items(session, student_id, run.id) if changed else items), dropped


def _question_out(session: Session, item: Item, names: dict[uuid.UUID, str]) -> QuestionOut:
    q = get_approved_question(session, item.question_id)
    assert q is not None  # _refresh_pending replaced or skipped every pending item that was pulled
    return QuestionOut(numeric=_numeric_flag(session, item.question_id), id=q.id, concept_id=q.concept_id, concept_name=names.get(q.concept_id, ""), kind=q.kind,
                       stem=q.stem, options=[{"id": o.id, "text": o.text} for o in q.options], position=item.position)


def _numeric_flag(session: Session, question_id: uuid.UUID) -> NumericFlag | None:
    """Whether the question also needs a number, and the unit to expect. Nothing else of the key is read out."""
    key = get_answer_key(session, question_id)
    if key is None or not key.numeric_key:
        return None
    return NumericFlag(unit=key.numeric_key.get("unit") or None)


def _run_out(session: Session, student_id: uuid.UUID, run: Run, items: list[Item], frequency: str,
             skipped: list[SkippedConcept] | None = None) -> RunOut:
    concept_ids = [uuid.UUID(c) for c in run.concept_ids]
    names = _names(session, list({*concept_ids, *(i.concept_id for i in items)}))
    pending = next((i for i in items if i.status == "pending"), None)
    return RunOut(
        id=run.id, kind=run.kind, status=run.status, chapter_id=run.chapter_id,
        concepts=[ConceptRef(id=c, name=names.get(c, "")) for c in concept_ids],
        progress=_progress(items),
        next_question=_question_out(session, pending, names) if pending and run.status == "in_progress" else None,
        question_frequency=frequency, notes=[i.note for i in items if i.note], skipped_concepts=skipped or [],
        next_topic_open=run.kind == "topic_test" and run.status == "finished",
        summary=_typed_summary(session, run), walk=_walk(session, student_id, run),
    )


def _typed_summary(session: Session, run: Run) -> dict[str, Any] | None:
    """The stored summary with its kind named (so the response can tell the three shapes apart) and, for a topic
    test, the topic that follows the last one tested."""
    if run.summary is None:
        return None
    typed = {**run.summary, "kind": run.kind}
    if run.kind == "topic_test":
        typed["next_topic"] = nexttopic.next_topic(session, uuid.UUID(run.concept_ids[-1]))
    return typed


def _walk(session: Session, student_id: uuid.UUID, run: Run) -> WalkView | None:
    if run.kind != "root_check":
        return None
    return walk.get_walk(session, student_id, uuid.UUID(run.concept_ids[0]))


def _sync(session: Session, student_id: uuid.UUID, run: Run) -> tuple[Run, list[Item]]:
    """Bring a run up to date (pulled questions, automatic finish) and return it with its items."""
    items, dropped = _refresh_pending(session, student_id, run, store.items(session, student_id, run.id))
    if run.kind == "root_check":
        for item in dropped:  # a check that could not be served is "no evidence", never a gap
            rootcheck.report(session, student_id, run, item.concept_id, True)
    elif run.status == "in_progress" and not any(i.status == "pending" for i in items):
        _finish(session, student_id, run, items)
    else:
        return run, items
    return store.get_run(session, student_id, run.id), store.items(session, student_id, run.id)  # type: ignore[return-value]


def get_run(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, kind: str, frequency: str,
            skipped: list[SkippedConcept] | None = None) -> RunOut:
    run, items = _sync(session, student_id, _load(session, student_id, run_id, kind))
    return _run_out(session, student_id, run, items, frequency, skipped)


def list_open_runs(session: Session, student_id: uuid.UUID) -> list[tuple[Run, Progress]]:
    return [(r, _progress(store.items(session, student_id, r.id))) for r in store.list_open(session, student_id)]


# ---- starting ------------------------------------------------------------------------------------------

def start_diagnostic(session: Session, student_id: uuid.UUID, body: DiagnosticStartIn,
                     frequency: str) -> tuple[RunOut, bool]:
    """Returns the run and whether it was created (False: the open one for this chapter is resumed)."""
    existing = store.find_open(session, student_id, "diagnostic", chapter_id=body.chapter_id)
    if existing:
        return get_run(session, student_id, existing.id, "diagnostic", frequency), False
    concepts = planning.chapter_concepts(session, body.chapter_id, body.subject)
    if not concepts:
        raise ApiError(404, "chapter_not_found", "That chapter does not exist.")
    specs = planning.diagnostic_specs(session, concepts)
    if not specs:
        raise ApiError(409, "no_questions_available", "There are no questions for this chapter yet.")
    run_id = store.create_run(session, student_id, "diagnostic", body.chapter_id,
                              list(dict.fromkeys(s.concept_id for s in specs)), specs)
    return get_run(session, student_id, run_id, "diagnostic", frequency), True


def start_test(session: Session, student_id: uuid.UUID, body: TestStartIn, frequency: str) -> tuple[RunOut, bool]:
    """A topic test for the given concepts or for a whole chapter. Resumes the open one for the same ask."""
    if body.concept_ids:
        ids = list(dict.fromkeys(body.concept_ids))
        existing = store.find_open(session, student_id, "topic_test", concept_ids=ids)
        concepts = list(session.scalars(select(Concept).where(Concept.id.in_(ids), Concept.status == "approved")))
        chapter_id = None
    else:
        chapter_id = body.chapter_id
        existing = store.find_open(session, student_id, "topic_test", chapter_id=chapter_id)
        concepts = planning.chapter_concepts(session, chapter_id, body.subject)
        if not concepts and not existing:
            raise ApiError(404, "chapter_not_found", "That chapter does not exist.")
    if existing:
        return get_run(session, student_id, existing.id, "topic_test", frequency), False
    specs, left_out = planning.topic_test_specs(session, concepts)
    if not specs:
        raise ApiError(409, "no_questions_available", "There are no test questions for this yet.")
    run_id = store.create_run(session, student_id, "topic_test", chapter_id,
                              list(dict.fromkeys(s.concept_id for s in specs)), specs)
    skipped = [SkippedConcept(id=c.id, name=c.name, reason=reason) for c, reason in left_out]
    return get_run(session, student_id, run_id, "topic_test", frequency, skipped), True


def start_root_check(session: Session, student_id: uuid.UUID, body: RootCheckStartIn,
                     frequency: str) -> tuple[RunOut, bool]:
    """The short prerequisite checks for a concept failed twice. Resumes (or returns) the one that exists."""
    run_id, created = rootcheck.start(session, student_id, body.concept_id)
    return get_run(session, student_id, run_id, "root_check", frequency), created


# ---- answering -----------------------------------------------------------------------------------------

def _find_item(items: list[Item], question_id: uuid.UUID) -> Item:
    item = next((i for i in items if i.question_id == question_id), None)
    if item is None:
        raise ApiError(409, "not_next_question", "That question is not the next one in this quiz.")
    return item


def _require_next(items: list[Item], item: Item) -> None:
    first_pending = next((i for i in items if i.status == "pending"), None)
    if first_pending is None or first_pending.position != item.position:
        raise ApiError(409, "not_next_question", "That question is not the next one in this quiz.")


def _verdict(run: Run, items: list[Item]) -> tuple[bool, Progress]:
    return run.status == "finished", _progress(items)


def answer(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, kind: str, body: AnswerIn) -> AnswerOut:
    run, items = _sync(session, student_id, _load(session, student_id, run_id, kind))
    item = _find_item(items, body.question_id)

    if item.status != "pending":  # a retry of an answer we already hold
        if item.status == "answered" and set(item.selected or []) == set(body.selected):
            finished, progress = _verdict(run, items)
            return AnswerOut(passed=bool(item.passed), band=item.band, finished=finished, progress=progress)
        raise ApiError(409, "already_answered", "That question already has an answer.")
    if run.status == "finished":
        raise ApiError(409, "run_finished", "This quiz is finished.")
    _require_next(items, item)

    question = get_approved_question(session, item.question_id)
    key = get_answer_key(session, item.question_id)  # the only place a key is read, at submit time
    if question is None or key is None:
        raise ApiError(409, "question_unavailable", "That question cannot be answered right now.")
    try:
        result = grading.grade(question.kind, [o.id for o in question.options], key.correct_option_ids,
                               body.selected)
    except grading.SelectionError as exc:
        raise ApiError(422, "invalid_selection", str(exc)) from None
    response: dict[str, Any] = {"selected": body.selected, "kind": question.kind}
    check = None
    if key.numeric_key:  # a calculation: code checks the number and the unit against the key
        if body.numeric is None:
            raise ApiError(422, "numeric_answer_required", "This question also needs your numeric answer.")
        try:
            check = numeric.check_numeric(body.numeric.value, body.numeric.unit, key.numeric_key)
        except numeric.NumericError:
            raise ApiError(422, "invalid_numeric_answer", "Enter your answer as a number.") from None
        response["numeric"] = {"value": body.numeric.value, "unit": body.numeric.unit}
        if not check.correct:
            result = AttemptResult(score=0.0, passed=False)
    band = grading.band_for(result)

    attempt = AttemptIn(
        attempt_id=item.attempt_id, question_id=item.question_id, correct=result.passed, score=result.score,
        response=response, confidence=body.confidence, response_ms=body.response_ms, context=CONTEXT[kind])
    _grade_into_model(session, student_id, kind, attempt)
    _record_diagnosis(session, student_id, item, [o.id for o in question.options], key, body, result, check)
    _record_event(session, student_id, run, item, result, body)
    struggle.after_answer(session, student_id, item.question_id, correct=result.passed,
                          response_ms=body.response_ms)  # a struggled question lands in the notes by itself

    store.mark_answered(session, student_id, run.id, item.position, selected=body.selected,
                        confidence=body.confidence.value, passed=result.passed, band=band)
    if kind == "root_check":
        rootcheck.report(session, student_id, run, item.concept_id, result.passed)
    run, items = _sync(session, student_id, run)
    finished, progress = _verdict(run, items)
    return AnswerOut(passed=result.passed, band=band, finished=finished, progress=progress)


def _grade_into_model(session: Session, student_id: uuid.UUID, kind: str, attempt: AttemptIn) -> None:
    if kind == "diagnostic":
        apply_diagnostic(session, student_id, [attempt])
    else:
        record_attempt(session, student_id, attempt)


def _record_diagnosis(session: Session, student_id: uuid.UUID, item: Item, option_ids: list[str],
                      key: AnswerKeyView, body: AnswerIn, result: AttemptResult,
                      check: numeric.NumericCheck | None) -> None:
    """Wrong options linked to a named belief make a hypothesis; a pass resolves the beliefs the student did
    not fall for; a wrong number is checked for known slips. Then the concept is recomputed."""
    chosen = set(body.selected)
    linked = key.option_beliefs
    fell_for = {linked[o] for o in chosen - key.correct_option_ids if o in linked}
    for belief in sorted(fell_for):
        record_wrong_option(session, student_id, belief, item.question_id, body.confidence,
                            is_confirmation=item.purpose == "C")
    if result.passed:
        avoided = {linked[o] for o in option_ids if o not in key.correct_option_ids and o not in chosen
                   and o in linked}
        for belief in sorted(avoided - fell_for):
            record_belief_pass(session, student_id, belief, item.question_id)
    if check is not None and not check.correct and check.value is not None:
        spec = key.numeric_key or {}
        check_number_mistake(session, student_id, item.question_id, check.value, float(spec["value"]),
                             spec.get("known_factors", ()), body.confidence)
    refresh_concept(session, student_id, item.concept_id)


def _record_event(session: Session, student_id: uuid.UUID, run: Run, item: Item, result: AttemptResult,
                  body: AnswerIn) -> None:
    details = {"source": "assessment", "kind": run.kind, "purpose": item.purpose, "passed": result.passed,
               "confidence": body.confidence.value}  # no ids in strings: a digit run can look like a phone number
    event = (DiagnosticAnswered(type="diagnostic_answered", concept_id=item.concept_id, details=details)
             if run.kind == "diagnostic"
             else QuestionAnswered(type="question_answered", concept_id=item.concept_id, details=details))
    record_event(session, student_id, event)


def skip(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, body: SkipIn) -> SkipOut:
    """A student may skip a diagnostic question; the app then says what it does not know."""
    run, items = _sync(session, student_id, _load(session, student_id, run_id, "diagnostic"))
    item = _find_item(items, body.question_id)
    if item.status != "pending":
        raise ApiError(409, "already_answered", "That question already has an answer.")
    if run.status == "finished":
        raise ApiError(409, "run_finished", "This quiz is finished.")
    _require_next(items, item)
    store.skip_item(session, student_id, run.id, item.position)
    struggle.after_skip(session, student_id, item.question_id)
    record_event(session, student_id, DiagnosticAnswered(
        type="diagnostic_answered", concept_id=item.concept_id,
        details={"source": "assessment", "kind": "diagnostic", "purpose": item.purpose, "skipped": True}))
    run, items = _sync(session, student_id, run)
    finished, progress = _verdict(run, items)
    return SkipOut(finished=finished, progress=progress)


# ---- finishing -----------------------------------------------------------------------------------------

def _summarise_topic_test(session: Session, student_id: uuid.UUID, items: list[Item]) -> dict[str, Any]:
    """One `apply_topic_test` per concept whose A, B and C are all answered (and still approved: the learner
    model only sees approved questions). The attempts already exist, so the call recomputes and returns."""
    rows = []
    for concept_id in dict.fromkeys(i.concept_id for i in items):
        mine = [i for i in items if i.concept_id == concept_id]
        answered = [i for i in mine if i.status == "answered"]
        complete = (len(mine) == len(answered) == 3 and
                    all(get_approved_question(session, i.question_id) for i in answered))
        if complete:
            status = apply_topic_test(session, student_id, concept_id, [
                AttemptIn(attempt_id=i.attempt_id, question_id=i.question_id, correct=bool(i.passed),
                          score=1.0 if i.passed else 0.0, response={"selected": i.selected or []},
                          confidence=Confidence(i.confidence), context="topic_test") for i in answered])
        else:
            status = concept_status(session, student_id, concept_id)
        if status:
            rows.append((status, len(answered) == len(mine) and all(i.passed for i in answered), len(answered)))
    return summary.topic_test_summary(rows)


def _summarise(session: Session, student_id: uuid.UUID, run: Run, items: list[Item]) -> dict[str, Any]:
    if run.kind == "topic_test":
        return _summarise_topic_test(session, student_id, items)
    concept_ids = list(dict.fromkeys(i.concept_id for i in items))
    answered = {i.concept_id for i in items if i.status == "answered"}
    statuses = {c: concept_status(session, student_id, c) for c in concept_ids}
    return summary.diagnostic_summary(
        [statuses[c] for c in concept_ids if c in answered and statuses[c]],
        [(c, statuses[c].name if statuses[c] else "") for c in concept_ids if c not in answered])


def _finish(session: Session, student_id: uuid.UUID, run: Run, items: list[Item]) -> None:
    store.finish_run(session, student_id, run.id, _summarise(session, student_id, run, items))


def finish(session: Session, student_id: uuid.UUID, run_id: uuid.UUID, kind: str, frequency: str) -> RunOut:
    run, items = _sync(session, student_id, _load(session, student_id, run_id, kind))
    if run.status == "in_progress":
        raise ApiError(409, "run_not_complete", "Answer the remaining questions first.")
    return _run_out(session, student_id, run, items, frequency)
