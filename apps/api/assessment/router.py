"""Routes of the assessment component. Mounted by app.py behind the consent gate.

The student id comes only from the token (through `require_consent`). The same run routes exist for the
three kinds of run; a run of another kind is a 404.
"""

import uuid
from collections.abc import Callable

from fastapi import APIRouter, Depends, Response
from sqlalchemy import Engine

from assessment import service
from assessment.schemas import (
    AnswerIn,
    AnswerOut,
    DiagnosticStartIn,
    FinishIn,
    OpenRun,
    OpenRuns,
    RootCheckStartIn,
    RunOut,
    SkipIn,
    SkipOut,
    TestStartIn,
)
from common.auth import get_engine
from db.session import student_session
from identity_consent.deps import require_consent
from identity_consent.preferences import effective_question_frequency

router = APIRouter(prefix="/api/v1/assessment", tags=["assessment"])

KINDS = {"diagnostics": "diagnostic", "tests": "topic_test", "root-checks": "root_check"}


def _created(response: Response, created: bool) -> None:
    response.status_code = 201 if created else 200


@router.post("/diagnostics", response_model=RunOut, status_code=201)
def start_diagnostic(body: DiagnosticStartIn, response: Response, student_id: uuid.UUID = Depends(require_consent),
                     engine: Engine = Depends(get_engine)):
    frequency = effective_question_frequency(engine, student_id)
    with student_session(engine, student_id) as session:
        run, created = service.start_diagnostic(session, student_id, body, frequency)
    _created(response, created)
    return run


@router.post("/tests", response_model=RunOut, status_code=201)
def start_test(body: TestStartIn, response: Response, student_id: uuid.UUID = Depends(require_consent),
               engine: Engine = Depends(get_engine)):
    frequency = effective_question_frequency(engine, student_id)
    with student_session(engine, student_id) as session:
        run, created = service.start_test(session, student_id, body, frequency)
    _created(response, created)
    return run


@router.post("/root-checks", response_model=RunOut, status_code=201)
def start_root_check(body: RootCheckStartIn, response: Response, student_id: uuid.UUID = Depends(require_consent),
                     engine: Engine = Depends(get_engine)):
    frequency = effective_question_frequency(engine, student_id)
    with student_session(engine, student_id) as session:
        run, created = service.start_root_check(session, student_id, body, frequency)
    _created(response, created)
    return run


@router.get("/runs/in-progress", response_model=OpenRuns)
def runs_in_progress(student_id: uuid.UUID = Depends(require_consent), engine: Engine = Depends(get_engine)):
    """The student's open quizzes, so the app can offer to continue after it was closed."""
    with student_session(engine, student_id) as session:
        return OpenRuns(runs=[OpenRun(id=r.id, kind=r.kind, chapter_id=r.chapter_id, progress=p)
                              for r, p in service.list_open_runs(session, student_id)])


def _register_run_routes(prefix: str, kind: str) -> None:
    def get_run(run_id: uuid.UUID, student_id: uuid.UUID = Depends(require_consent),
                engine: Engine = Depends(get_engine)):
        frequency = effective_question_frequency(engine, student_id)
        with student_session(engine, student_id) as session:
            return service.get_run(session, student_id, run_id, kind, frequency)

    def post_answer(run_id: uuid.UUID, body: AnswerIn, student_id: uuid.UUID = Depends(require_consent),
                    engine: Engine = Depends(get_engine)):
        with student_session(engine, student_id) as session:
            return service.answer(session, student_id, run_id, kind, body)

    def post_finish(run_id: uuid.UUID, body: FinishIn, student_id: uuid.UUID = Depends(require_consent),
                    engine: Engine = Depends(get_engine)):
        frequency = effective_question_frequency(engine, student_id)
        with student_session(engine, student_id) as session:
            return service.finish(session, student_id, run_id, kind, frequency)

    router.add_api_route(f"/{prefix}/{{run_id}}", get_run, methods=["GET"], response_model=RunOut)
    router.add_api_route(f"/{prefix}/{{run_id}}/answers", post_answer, methods=["POST"], response_model=AnswerOut)
    router.add_api_route(f"/{prefix}/{{run_id}}/finish", post_finish, methods=["POST"], response_model=RunOut)


for _prefix, _kind in KINDS.items():
    _register_run_routes(_prefix, _kind)


@router.post("/diagnostics/{run_id}/skip", response_model=SkipOut)
def skip_question(run_id: uuid.UUID, body: SkipIn, student_id: uuid.UUID = Depends(require_consent),
                  engine: Engine = Depends(get_engine)):
    with student_session(engine, student_id) as session:
        return service.skip(session, student_id, run_id, body)
