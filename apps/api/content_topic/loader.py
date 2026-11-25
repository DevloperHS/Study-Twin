"""Reads chapter folders into models. Problems are returned as Issues, never raised, so one run lists them all."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from pydantic import ValidationError

from content_topic.models import FILES, AnswerKeys, Chapter, Lessons, Questions

SKIP_DIRS = {"schema"}
REPO_ROOT = Path(__file__).resolve().parents[3]


@dataclass(frozen=True, slots=True)
class Issue:
    code: str
    message: str
    where: str  # a file path or an item id

    def __str__(self) -> str:
        return f"{self.where}: [{self.code}] {self.message}"


@dataclass(frozen=True, slots=True)
class ChapterBundle:
    directory: Path
    chapter: Chapter
    lessons: Lessons
    questions: Questions
    keys: AnswerKeys


def resolve_root(path: str | Path) -> Path:
    """A relative path that is not found from here is tried from the repository root."""
    p = Path(path)
    if p.exists() or p.is_absolute():
        return p
    return REPO_ROOT / p


def chapter_dirs(root: Path) -> list[Path]:
    """Folders at <root>/<subject>/<chapter> that hold any content file."""
    found = []
    for subject in sorted(p for p in root.iterdir() if p.is_dir() and p.name not in SKIP_DIRS):
        for chapter in sorted(p for p in subject.iterdir() if p.is_dir()):
            if any((chapter / f"{name}.json").exists() for name in FILES):
                found.append(chapter)
    return found


def _read(path: Path, model, issues: list[Issue]):
    if not path.exists():
        issues.append(Issue("missing_file", "file is missing", str(path)))
        return None
    try:
        return model.model_validate(json.loads(path.read_text(encoding="utf-8")))
    except json.JSONDecodeError as e:
        issues.append(Issue("parse_error", f"not valid JSON: {e}", str(path)))
    except ValidationError as e:
        for err in e.errors():
            loc = ".".join(str(x) for x in err["loc"])
            issues.append(Issue("parse_error", f"{loc}: {err['msg']}", str(path)))
    return None


def load_chapter(directory: Path, issues: list[Issue]) -> ChapterBundle | None:
    before = len(issues)
    parts = [_read(directory / f"{name}.json", model, issues) for name, model in FILES.items()]
    if len(issues) > before:
        return None
    chapter, lessons, questions, keys = parts
    return ChapterBundle(directory, chapter, lessons, questions, keys)


def load_tree(root: Path) -> tuple[list[ChapterBundle], list[Issue]]:
    issues: list[Issue] = []
    bundles = [b for d in chapter_dirs(root) if (b := load_chapter(d, issues))]
    return bundles, issues
