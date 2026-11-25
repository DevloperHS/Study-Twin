"""STATE.md: what is done, what remains and how to resume. Written after every run, including a stopped one."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime

from content_build.records import ConceptRecord
from content_build.spec import ChapterSpec, ordered_concepts

RESUME = "uv run --directory apps/api python ../../content_build/run.py build"


@dataclass
class RunResult:
    stopped: str = "complete"  # "complete", "quota: <tier>" or "error: <type>"
    done: list[str] = field(default_factory=list)
    held: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)  # replies that could not be used this run
    remaining: list[str] = field(default_factory=list)
    drafted: int = 0
    kept: int = 0
    dropped: int = 0
    calls: dict[str, int] = field(default_factory=dict)
    cache_hits: int = 0


def render_state(chapters: list[ChapterSpec], records: dict[str, ConceptRecord], result: RunResult) -> str:
    when = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
    lines = ["# Content build state", "", f"Updated {when}. Run ended: **{result.stopped}**.", ""]
    lines.append(f"Concepts finished: {len(result.done)}. Held back: {len(result.held)}. "
                 f"Still to build: {len(result.remaining)}.")
    lines.append(f"Questions drafted {result.drafted}, kept {result.kept}, dropped {result.dropped}.")
    lines.append(f"Model calls this run: {result.calls or 'none'}. Served from the disk cache: {result.cache_hits}.")
    lines.append("")
    for chapter in chapters:
        lines += [f"## {chapter.title}", ""]
        for _, concept in [x for x in ordered_concepts(chapters) if x[0].id == chapter.id]:
            record = records.get(concept.id)
            if record is None:
                note = "failed this run (reply unusable), will be tried again" if concept.id in result.failed else "to do"
            elif record.state == "done":
                note = f"done: {len(record.questions)} questions kept, {len(record.lesson.blocks) if record.lesson else 0} blocks"
            else:
                note = f"held back: {record.reason}"
            lines.append(f"- `{concept.id}`: {note}")
        lines.append("")
    if result.stopped.startswith("quota"):
        lines += ["The free quota ran out. The Gemini free tier day resets at midnight Pacific time.", ""]
    if result.remaining:
        lines += ["## How to resume", "", f"`{RESUME}`", "",
                  "Finished concepts and every earlier model reply are kept on disk, so nothing is asked twice.",
                  "Add `--writer <model>` to draft with another model. Check calls always use the check model, and a "
                  "run stops if that model is down, so a question is never checked by the model that wrote it.", ""]
    lines += ["All items are `checks_passed`. A person approves them (see `docs/REVIEW-QUEUE.md`).", ""]
    return "\n".join(lines)
