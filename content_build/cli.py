"""Commands: plan (no calls), build (calls until done or the quota is used up), write (files from checkpoints)."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

from content_build.chain_maths import MATHS_CHAIN
from content_build.drafts import OverviewDraft
from content_build.env import load_env
from content_build.gateway import Gateway
from content_build.pipeline import Pipeline
from content_build.records import ConceptRecord
from content_build.spec import ChapterSpec, ordered_concepts
from content_build.store import BuildLog, JsonStore, ResponseCache

PACKAGE = Path(__file__).resolve().parent
REPO_ROOT = PACKAGE.parent
USAGE = "usage: python -m content_build <plan|build|write>"


def plan_text(chapters: list[ChapterSpec], store: JsonStore) -> str:
    pending = [(ch, c) for ch, c in ordered_concepts(chapters) if store.load(c.id, ConceptRecord) is None]
    total = len(ordered_concepts(chapters))
    overviews = {ch.id for ch, _ in pending if store.load(f"overview-{ch.id}", OverviewDraft) is None}
    return "\n".join([
        f"{total} concepts, {len(pending)} to build, {total - len(pending)} already checkpointed.",
        "Calls needed if nothing needs a rewrite (each rewrite adds one main call, each blind recheck one check call):",
        f"  main model: {len(overviews) + 2 * len(pending)} calls (overviews {len(overviews)}, "
        "lesson and questions 2 per concept)",
        f"  check model: {len(pending)} calls (one blind check per concept)",
        "Free tier is about 20 requests a day per model and 5 a minute: expect to resume on later days.",
    ])


def _pipeline(chapters: list[ChapterSpec], gateway: Gateway | None) -> Pipeline:
    return Pipeline(chapters, gateway, JsonStore(PACKAGE / "checkpoints"), BuildLog(PACKAGE / "build-log.jsonl"),
                    REPO_ROOT / "content", PACKAGE / "STATE.md")


async def _build(chapters: list[ChapterSpec]) -> int:
    from llm import GeminiClient, LLMSettings

    env = load_env(REPO_ROOT)
    if not env.get("GEMINI_API_KEY"):
        print("GEMINI_API_KEY is not set in the repo-root .env")
        return 2
    settings = LLMSettings.from_env(env)
    client = GeminiClient(settings)
    try:
        gateway = Gateway(client, ResponseCache(PACKAGE / ".cache" / "responses"), model_for=settings.model_for)
        result = await _pipeline(chapters, gateway).run()
    finally:
        await client.aclose()
    print(f"run ended: {result.stopped}")
    print(f"done {len(result.done)}, held {len(result.held)}, remaining {len(result.remaining)}")
    print(f"questions drafted {result.drafted}, kept {result.kept}, dropped {result.dropped}")
    print(f"model calls {result.calls}, from cache {result.cache_hits}")
    return 0 if result.stopped == "complete" else 3


def main(argv: list[str] | None = None, chapters: list[ChapterSpec] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    chapters = chapters or MATHS_CHAIN
    command = args[0] if len(args) == 1 else ""
    if command == "plan":
        print(plan_text(chapters, JsonStore(PACKAGE / "checkpoints")))
        return 0
    if command == "build":
        return asyncio.run(_build(chapters))
    if command == "write":
        for path in _pipeline(chapters, None).write_output():
            print(path)
        return 0
    print(USAGE)
    return 2
