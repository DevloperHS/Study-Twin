"""Staff status changes and pulling, against a real database. The sink is a real class that satisfies the
AuditSink interface and keeps entries in a list; events_audit will supply the database-backed one."""

import logging
import uuid

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from content_topic.audit import AuditEntry, LogAuditSink, configure_audit_sink
from content_topic.ids import block_uuid, concept_uuid, question_uuid
from content_topic.importer import import_tree
from content_topic.status import ItemNotFound, pull_reported_target, set_item_status
from db.content import list_approved_questions
from db.models import Concept, LessonBlock, Question
from tests.integration.content_topic.conftest import approve_everything
from tests.unit.content_topic.builders import edit_json


class ListSink:
    def __init__(self):
        self.entries: list[tuple[Session, AuditEntry]] = []

    def record(self, session: Session, entry: AuditEntry) -> None:
        self.entries.append((session, entry))


@pytest.fixture
def approved_db(owner_engine, content_root):
    approve_everything(content_root)
    import_tree(owner_engine, content_root)
    return owner_engine


def test_pulling_a_question_hides_it_and_writes_one_audit_entry(approved_db, app_engine):
    sink = ListSink()
    qid = question_uuid("fx.rate.qa", 1)
    with Session(approved_db) as s, s.begin():
        entry = set_item_status(s, "question", qid, "pulled", "reviewer-1", audit=sink)
        assert (entry.before, entry.after, entry.actor) == ("approved", "pulled", "reviewer-1")
        assert sink.entries == [(s, entry)]  # recorded through the caller's own transaction
    with Session(approved_db) as s:
        assert s.get(Question, qid).status == "pulled"
    with Session(app_engine) as s:  # a student's role can no longer see it
        concept = concept_uuid("fx.rate")
        assert qid not in {q.id for q in list_approved_questions(s, concept)}


def test_no_change_means_no_audit_entry(approved_db):
    sink = ListSink()
    with Session(approved_db) as s, s.begin():
        set_item_status(s, "lesson_block", block_uuid("fx.rate.b1", 1), "pulled", "r", audit=sink)
        assert set_item_status(s, "lesson_block", block_uuid("fx.rate.b1", 1), "pulled", "r", audit=sink) is None
    assert len(sink.entries) == 1


@pytest.mark.parametrize("status", ["approved", "nonsense"])
def test_approving_through_this_function_is_refused(approved_db, status):
    with Session(approved_db) as s, s.begin(), pytest.raises(ValueError):
        set_item_status(s, "question", question_uuid("fx.rate.qa", 1), status, "r", audit=ListSink())


def test_bad_type_actor_and_unknown_id(approved_db):
    with Session(approved_db) as s, s.begin():
        with pytest.raises(ValueError):
            set_item_status(s, "report", uuid.uuid4(), "pulled", "r", audit=ListSink())
        with pytest.raises(ValueError):
            set_item_status(s, "question", question_uuid("fx.rate.qa", 1), "pulled", " ", audit=ListSink())
        with pytest.raises(ItemNotFound):
            set_item_status(s, "question", uuid.uuid4(), "pulled", "r", audit=ListSink())


def test_a_draft_can_be_marked_checks_passed(owner_engine, content_root):
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s, s.begin():
        set_item_status(s, "concept", concept_uuid("fx.rate"), "checks_passed", "checker", audit=ListSink())
    with Session(owner_engine) as s:
        assert s.get(Concept, concept_uuid("fx.rate")).status == "checks_passed"


def test_pull_reported_target(approved_db):
    sink = ListSink()
    with Session(approved_db) as s, s.begin():
        assert pull_reported_target(s, "question", str(question_uuid("fx.rate.qb", 1)), audit=sink) == "pulled"
        assert pull_reported_target(s, "lesson_block", block_uuid("fx.rate.b2", 1), audit=sink) == "pulled"
        assert pull_reported_target(s, "explanation", uuid.uuid4(), audit=sink) is None
        assert pull_reported_target(s, "diagnosis", uuid.uuid4(), audit=sink) is None
    assert [e.actor for _, e in sink.entries] == ["system:report"] * 2
    with Session(approved_db) as s:
        assert s.get(LessonBlock, block_uuid("fx.rate.b2", 1)).status == "pulled"


def test_default_sink_logs_so_a_pull_is_never_silent(approved_db, caplog):
    configure_audit_sink(LogAuditSink())
    with caplog.at_level(logging.INFO, logger="content_topic.audit"), Session(approved_db) as s, s.begin():
        set_item_status(s, "question", question_uuid("fx.rate.qc", 1), "pulled", "reviewer-2")
    assert "reviewer-2" in caplog.text and "pulled" in caplog.text


def test_a_newer_approved_version_pulls_the_older_one(approved_db, content_root):
    """The importer pulls the superseded version so students never see both."""
    edit_json(content_root / "maths/mini-diff", "questions", lambda q: q["questions"][0].update(prompt="Better?"))
    import_tree(approved_db, content_root)  # makes v2 as a draft
    with Session(approved_db) as s:
        assert s.get(Question, question_uuid("fx.rate.qa", 2)).status == "draft"

    def human_approves(q):
        q["questions"][0].update(version=2, status="approved", approved_by="Dr Rao")
    edit_json(content_root / "maths/mini-diff", "questions", human_approves)
    import_tree(approved_db, content_root)
    with Session(approved_db) as s:
        by_version = {q.version: q.status for q in s.scalars(
            select(Question).where(Question.concept_id == concept_uuid("fx.rate"), Question.purpose == "A"))}
    assert by_version == {1: "pulled", 2: "approved"}
