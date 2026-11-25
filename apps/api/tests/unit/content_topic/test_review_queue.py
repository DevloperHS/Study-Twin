import shutil
import subprocess
import sys
from pathlib import Path

from content_topic.review_queue import build_queue
from tests.unit.content_topic.builders import edit_json

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "content"
API_DIR = Path(__file__).resolve().parents[3]


def test_nothing_waiting_when_all_are_draft():
    text = build_queue(FIXTURES / "valid")
    assert "Nothing is waiting for review." in text


def test_checks_passed_items_are_grouped_by_chapter(tmp_path):
    root = tmp_path / "c"
    shutil.copytree(FIXTURES / "valid", root)
    diff, apps = root / "maths/mini-diff", root / "maths/mini-apps"
    edit_json(diff, "chapter", lambda c: (c.update(status="checks_passed"),
                                          c["concepts"][0].update(status="checks_passed")))
    edit_json(diff, "lessons", lambda lsn: lsn["blocks"][1].update(status="checks_passed"))
    edit_json(diff, "questions", lambda q: q["questions"][4].update(status="checks_passed"))
    edit_json(apps, "questions", lambda q: q["questions"][0].update(status="approved", approved_by="Dr Rao"))
    text = build_queue(root)
    assert "4 items waiting" in text
    diff_part, _, rest = text.partition("## maths / Chapter mini-apps")
    assert "## maths / Chapter mini-diff" in diff_part and rest == ""  # mini-apps has nothing, so no section
    for expected in ("fx.rate", "fx.rate.b2", "fx.slope.qb", "overview"):
        assert expected in diff_part
    assert "fx.max-min.qa" not in text  # approved, not waiting
    assert "mini-diff/questions.json" in text.replace("\\", "/")  # tells the reviewer where to look


def test_unreadable_chapters_are_reported_not_hidden(tmp_path):
    root = tmp_path / "c"
    shutil.copytree(FIXTURES / "valid", root)
    (root / "maths/mini-diff/lessons.json").write_text("{", encoding="utf-8")
    assert "Could not read" in build_queue(root)


def test_cli_writes_the_file(tmp_path):
    out = tmp_path / "queue.md"
    done = subprocess.run([sys.executable, "-m", "content_topic.review_queue", str(FIXTURES / "valid"), "--out",
                           str(out)], cwd=API_DIR, capture_output=True, text=True, check=False)
    assert done.returncode == 0 and out.read_text(encoding="utf-8").startswith("# Review queue")
