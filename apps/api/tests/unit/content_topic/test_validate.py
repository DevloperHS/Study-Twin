"""The validator, run on real content files: committed fixtures, and copies with one deliberate break."""

import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from content_topic.validate import validate_tree
from tests.unit.content_topic.builders import edit_json

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "content"
API_DIR = Path(__file__).resolve().parents[3]
CH = "maths/mini-diff"


def codes(root: Path) -> set[str]:
    return {i.code for i in validate_tree(root)}


@pytest.fixture
def tree(tmp_path) -> Path:
    shutil.copytree(FIXTURES / "valid", tmp_path / "c")
    return tmp_path / "c"


def test_valid_fixture_has_no_issues():
    assert validate_tree(FIXTURES / "valid") == []


@pytest.mark.parametrize("name,code", [
    ("broken-cycle", "prerequisite_cycle"),
    ("broken-no-sources", "missing_sources"),
    ("broken-reused-scenario", "reused_scenario"),
    ("broken-approved-no-reviewer", "approved_without_reviewer"),
])
def test_committed_broken_fixtures_are_rejected(name, code):
    assert code in codes(FIXTURES / name)


def break_(tree: Path, name: str, change) -> None:
    edit_json(tree / CH, name, change)


def drop_question(purpose):
    def change(q):
        q["questions"] = [x for x in q["questions"] if not (x["concept"] == "fx.slope" and x["purpose"] == purpose)]
    return change


@pytest.mark.parametrize("purpose", ["A", "B", "C"])
def test_concept_without_each_question_purpose_is_rejected(tree, purpose):
    break_(tree, "questions", drop_question(purpose))
    assert "missing_question" in codes(tree)


def test_edge_to_unknown_concept(tree):
    break_(tree, "chapter", lambda c: c["concepts"][1].update(prerequisites=["fx.nope"]))
    assert "unknown_concept" in codes(tree)


def test_self_edge_is_a_cycle(tree):
    break_(tree, "chapter", lambda c: c["concepts"][0].update(prerequisites=["fx.rate"]))
    assert "prerequisite_cycle" in codes(tree)


def test_wrong_option_counts(tree):
    def change(q):
        q["questions"][0]["options"].pop()  # A with 3
        q["questions"][1]["options"].pop()  # B with 4
    break_(tree, "questions", change)
    found = [i for i in validate_tree(tree) if i.code == "option_count"]
    assert len(found) == 2


def test_duplicate_question_id(tree):
    def change(q):
        q["questions"][1]["id"] = q["questions"][0]["id"]
    break_(tree, "questions", change)
    assert "duplicate_id" in codes(tree)


def test_duplicate_concept_id_across_chapters(tree):
    edit_json(tree / "maths/mini-apps", "chapter", lambda c: c["concepts"][0].update(id="fx.rate"))
    assert "duplicate_id" in codes(tree)


def test_scenario_reuse_ignores_case_and_punctuation(tree):
    def change(q):
        q["questions"][1]["scenario"] = q["questions"][0]["scenario"].upper().rstrip(".") + "!!"
    break_(tree, "questions", change)
    assert "reused_scenario" in codes(tree)


def test_approved_item_needs_approved_by_on_every_kind(tree):
    break_(tree, "chapter", lambda c: c["concepts"][0].update(status="approved"))
    break_(tree, "lessons", lambda lsn: lsn["blocks"][0].update(status="approved"))
    found = [i for i in validate_tree(tree) if i.code == "approved_without_reviewer"]
    assert len(found) == 2


def test_approved_with_reviewer_is_fine(tree):
    break_(tree, "chapter", lambda c: c["concepts"][0].update(status="approved", approved_by="Dr Rao"))
    assert validate_tree(tree) == []


def test_unparseable_and_unknown_fields_are_reported_not_raised(tree):
    (tree / CH / "lessons.json").write_text("{not json", encoding="utf-8")
    break_(tree, "chapter", lambda c: c.update(surprise=1))
    assert [i.code for i in validate_tree(tree)].count("parse_error") == 2


def test_missing_file(tree):
    (tree / CH / "answer_keys.json").unlink()
    assert "missing_file" in codes(tree)


def test_answer_key_rules(tree):
    def change(k):
        k["keys"][0]["correct"] = ["a", "b"]              # MCQ with two right answers
        k["keys"][1]["option_beliefs"].pop("c")           # wrong option without a named belief
        k["keys"][2]["option_beliefs"]["a"] = "fx.rate.qa.bel-b"  # correct option carrying a belief
        k["keys"][3]["option_beliefs"]["b"] = "no-such-belief"
        k["keys"].pop()                                   # question without a key
    break_(tree, "answer_keys", change)
    assert {"mcq_needs_one_correct", "wrong_option_without_belief", "correct_option_has_belief",
            "unknown_belief", "missing_key"} <= codes(tree)


def test_diagram_block_needs_ref_and_tags_must_exist(tree):
    def change(lsn):
        lsn["blocks"][2]["diagram_ref"] = None
        lsn["blocks"][0]["concept_tags"] = ["fx.ghost"]
        lsn["blocks"][1]["concept"] = "fx.ghost"
    break_(tree, "lessons", change)
    assert {"diagram_without_ref", "unknown_concept"} <= codes(tree)


def run_cli(*args: str, cwd: Path = API_DIR):
    return subprocess.run([sys.executable, "-m", "content_topic.validate", *args], cwd=cwd,
                          capture_output=True, text=True, check=False)


def test_cli_exit_codes_and_messages():
    ok = run_cli(str(FIXTURES / "valid"))
    assert ok.returncode == 0 and "0 problems" in ok.stdout
    bad = run_cli(str(FIXTURES / "broken-cycle"))
    assert bad.returncode == 1 and "prerequisite_cycle" in bad.stdout


def test_cli_empty_folder_is_ok_and_missing_folder_fails(tmp_path):
    assert run_cli(str(tmp_path)).returncode == 0
    assert run_cli(str(tmp_path / "nope")).returncode == 2
