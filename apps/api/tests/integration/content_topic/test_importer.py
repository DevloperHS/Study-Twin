"""The importer against a real Postgres, using the owner engine, on real content files."""

import json
import os
import subprocess
import sys

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from content_topic.ids import block_uuid, concept_uuid, question_uuid
from content_topic.importer import ContentInvalid, ImportConflict, import_tree
from db.models import AnswerKey, Concept, ConceptEdge, LessonBlock, Question
from tests.integration.content_topic.conftest import API_DIR, FIXTURES, approve_everything
from tests.unit.content_topic.builders import edit_json


def count(engine, model) -> int:
    with Session(engine) as s:
        return s.scalar(select(func.count()).select_from(model))


def statuses(engine, model) -> set[str]:
    with Session(engine) as s:
        return set(s.scalars(select(model.status)))


def test_loads_every_table_from_the_valid_fixture(owner_engine, content_root):
    report = import_tree(owner_engine, content_root)
    assert count(owner_engine, Concept) == 5
    assert count(owner_engine, ConceptEdge) == 4  # includes the edge across chapters
    assert count(owner_engine, Question) == 15
    assert count(owner_engine, AnswerKey) == 15
    assert count(owner_engine, LessonBlock) == 15 + 2  # lesson blocks plus one overview per chapter
    assert report.created["question"] == 15 and not report.updated and not report.new_versions


def test_answer_keys_are_in_their_own_table_with_named_beliefs(owner_engine, content_root):
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s:
        q = s.get(Question, question_uuid("fx.slope.qc", 1))
        key = s.get(AnswerKey, q.id)
        assert key.correct_option_ids == ["a", "c"]
        assert key.option_beliefs == {o: f"fx.slope.qc.bel-{o}" for o in "bde"}
        assert "Because" in key.explanation
        assert q.stem.startswith("Scenario of purpose C") and q.stem.endswith("Question C for fx.slope?")
        assert q.kind == "msq" and len(q.options) == 5


def test_importing_twice_changes_nothing(owner_engine, content_root):
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s:
        before = s.execute(text("SELECT id, updated_at FROM questions ORDER BY id")).all()
    second = import_tree(owner_engine, content_root)
    assert not second.changed and sum(second.unchanged.values()) > 0
    with Session(owner_engine) as s:
        assert s.execute(text("SELECT id, updated_at FROM questions ORDER BY id")).all() == before
    assert count(owner_engine, Question) == 15 and count(owner_engine, ConceptEdge) == 4


def test_nothing_is_approved_unless_the_file_says_so(owner_engine, content_root):
    edit_json(content_root / "maths/mini-diff", "chapter", lambda c: c.update(status="checks_passed"))
    import_tree(owner_engine, content_root)
    assert statuses(owner_engine, Concept) == {"draft"}
    assert "approved" not in statuses(owner_engine, LessonBlock) | statuses(owner_engine, Question)
    with Session(owner_engine) as s:
        overview = s.scalar(select(LessonBlock).where(LessonBlock.kind == "chapter_overview",
                                                      LessonBlock.status == "checks_passed"))
        assert json.loads(overview.body)["title"] == "Chapter mini-diff"


def test_a_person_approving_in_the_file_is_written_as_is(owner_engine, content_root):
    def approve(q):
        q["questions"][0].update(status="approved", approved_by="Dr Rao")
    edit_json(content_root / "maths/mini-diff", "questions", approve)
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s:
        q = s.get(Question, question_uuid("fx.rate.qa", 1))
        assert (q.status, q.approved_by) == ("approved", "Dr Rao")
    assert statuses(owner_engine, Concept) == {"draft"}


def test_unapproved_change_updates_the_same_row(owner_engine, content_root):
    import_tree(owner_engine, content_root)
    edit_json(content_root / "maths/mini-diff", "questions", lambda q: q["questions"][2].update(prompt="New words?"))
    edit_json(content_root / "maths/mini-diff", "lessons", lambda lsn: lsn["blocks"].reverse())
    report = import_tree(owner_engine, content_root)
    assert report.updated["question"] == 1 and not report.new_versions
    assert report.updated["lesson block"] == 6  # b1 and b3 of each concept swapped places
    assert count(owner_engine, Question) == 15
    with Session(owner_engine) as s:
        assert s.get(Question, question_uuid("fx.rate.qc", 1)).stem.endswith("New words?")


def test_changing_an_approved_item_adds_a_version_and_keeps_the_old_row(owner_engine, content_root):
    approve_everything(content_root)
    import_tree(owner_engine, content_root)
    assert statuses(owner_engine, Question) == {"approved"}
    edit_json(content_root / "maths/mini-diff", "questions", lambda q: q["questions"][0].update(prompt="Reworded?"))
    edit_json(content_root / "maths/mini-diff", "answer_keys", lambda k: k["keys"][3].update(explanation="Fixed."))
    report = import_tree(owner_engine, content_root)
    assert report.new_versions["question"] == 2
    with Session(owner_engine) as s:
        old, new = s.get(Question, question_uuid("fx.rate.qa", 1)), s.get(Question, question_uuid("fx.rate.qa", 2))
        assert old.status == "approved" and old.stem.endswith("Question A for fx.rate?")  # untouched
        assert new.status == "draft" and new.version == 2 and new.stem.endswith("Reworded?")
        assert s.get(AnswerKey, old.id) is not None and s.get(AnswerKey, new.id) is not None
        keyed = s.get(AnswerKey, question_uuid("fx.slope.qa", 2))
        assert keyed.explanation == "Fixed."
        assert s.get(AnswerKey, question_uuid("fx.slope.qa", 1)).explanation == "Because fx.slope.qa."
    again = import_tree(owner_engine, content_root)
    assert not again.changed  # idempotent after a new version too
    assert count(owner_engine, Question) == 17


def test_a_new_block_version_sits_beside_the_old_one(owner_engine, content_root):
    approve_everything(content_root)
    import_tree(owner_engine, content_root)
    edit_json(content_root / "maths/mini-diff", "lessons", lambda lsn: lsn["blocks"][0].update(body="Better words."))
    report = import_tree(owner_engine, content_root)
    assert report.new_versions["lesson block"] == 1
    with Session(owner_engine) as s:
        old, new = s.get(LessonBlock, block_uuid("fx.rate.b1", 1)), s.get(LessonBlock, block_uuid("fx.rate.b1", 2))
        assert old.status == "approved" and old.position == 100 and new.position == 101
        assert new.status == "draft" and new.body == "Better words."


def test_a_pulled_item_stays_pulled_on_reimport(owner_engine, content_root):
    approve_everything(content_root)
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s, s.begin():
        s.get(Question, question_uuid("fx.rate.qb", 1)).status = "pulled"
    report = import_tree(owner_engine, content_root)
    assert not report.changed
    assert "pulled" in statuses(owner_engine, Question)


def test_changing_an_approved_concept_is_a_conflict(owner_engine, content_root):
    approve_everything(content_root)
    import_tree(owner_engine, content_root)
    edit_json(content_root / "maths/mini-diff", "chapter", lambda c: c["concepts"][0].update(name="Renamed"))
    with pytest.raises(ImportConflict):
        import_tree(owner_engine, content_root)


def test_edges_follow_the_file(owner_engine, content_root):
    import_tree(owner_engine, content_root)
    edit_json(content_root / "maths/mini-diff", "chapter", lambda c: c["concepts"][2].update(prerequisites=["fx.rate"]))
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s:
        edges = set(s.execute(select(ConceptEdge.concept_id, ConceptEdge.prerequisite_id)).all())
    assert (concept_uuid("fx.chain"), concept_uuid("fx.rate")) in edges
    assert (concept_uuid("fx.chain"), concept_uuid("fx.slope")) not in edges


def test_invalid_content_writes_nothing(owner_engine):
    with pytest.raises(ContentInvalid) as err:
        import_tree(owner_engine, FIXTURES / "broken-cycle")
    assert err.value.issues and count(owner_engine, Concept) == 0


def test_the_app_role_cannot_be_used_to_import(app_engine, content_root):
    with pytest.raises(PermissionError):
        import_tree(app_engine, content_root)


def run_importer_cli(owner_engine, path):
    env = {**os.environ, "ALEMBIC_DATABASE_URL": owner_engine.url.render_as_string(hide_password=False)}
    return subprocess.run([sys.executable, "-m", "content_topic.importer", str(path)], cwd=API_DIR, env=env,
                          capture_output=True, text=True, check=False)


def test_cli_imports_and_reports(owner_engine, content_root):
    done = run_importer_cli(owner_engine, content_root)
    assert done.returncode == 0 and "created" in done.stdout
    assert count(owner_engine, Question) == 15
    again = run_importer_cli(owner_engine, content_root)
    assert again.returncode == 0 and "created: {}" in again.stdout


def test_cli_refuses_broken_content(owner_engine):
    done = run_importer_cli(owner_engine, FIXTURES / "broken-cycle")
    assert done.returncode == 1 and "prerequisite_cycle" in done.stdout and count(owner_engine, Concept) == 0
