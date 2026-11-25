"""The select-to-explain pipeline (docs/specs/explain.md section 5).

approved content -> selection check -> events -> cache -> limits -> privacy guard -> model -> cache.
Any AI failure ends as the written lesson text. The AI answer is never written to a score or a state.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import re
import uuid
from collections.abc import Mapping
from dataclasses import dataclass, replace

from sqlalchemy import Engine, select
from starlette.concurrency import run_in_threadpool

from common.errors import ApiError
from db.content import (
    LessonBlockView,
    get_approved_concept,
    list_approved_lesson_blocks,
    list_prerequisite_ids,
)
from db.models import LessonBlock
from db.session import student_session, system_session
from events_audit import DbAiCallSink, DbCounterStore, record_events
from events_audit.events import ExplainRequested, TextSelected
from explain.cache import DbExplanationCache, ExplainCacheKey
from explain.prompt import SourceBlock, build_prompt
from explain.schemas import LABEL_AI, LABEL_REVIEWED, ExplainRequest, ExplainResponse, SpanSelection
from explain.selection import SelectionError, check_span, formula_terms
from llm import (
    GeminiClient,
    LimitGate,
    LimitReached,
    Limits,
    LLMClient,
    LLMSettings,
    ModelTier,
    RateLimited,
    RetryPolicy,
    ensure_no_personal_data,
)

log = logging.getLogger(__name__)

MAX_ANSWER_CHARS = 4000
_TERM = re.compile(r"f(\d{1,3})")


@dataclass(frozen=True)
class Loaded:
    block: LessonBlockView
    concept_name: str
    selected_text: str
    selection_key: str
    event_details: dict
    context: list[LessonBlockView]


def _selection_error(message: str) -> ApiError:
    return ApiError(422, "selection_invalid", message)


class ExplainService:
    def __init__(self, engine: Engine, client: LLMClient | None, gate: LimitGate, cache: DbExplanationCache,
                 *, anon_salt: str) -> None:
        self._engine, self._client, self._gate, self._cache = engine, client, gate, cache
        self._salt = anon_salt.encode()

    def anon_id(self, student_id: uuid.UUID) -> str:
        """Opaque, stable id for the model and the limit counters. The student id never leaves."""
        return "a" + hmac.new(self._salt, student_id.bytes, hashlib.sha256).hexdigest()[:40]

    # ---- steps ----------------------------------------------------------------------------

    def _load(self, req: ExplainRequest) -> Loaded:
        """Approved block and concept only, and a selection that really lies in the block."""
        with system_session(self._engine) as s:
            row = s.scalars(select(LessonBlock).where(LessonBlock.id == req.block_id,
                                                      LessonBlock.status == "approved")).first()
            concept = get_approved_concept(s, row.concept_id) if row else None
            if row is None or concept is None:
                raise ApiError(404, "not_found", "That lesson block was not found.")
            blocks = list_approved_lesson_blocks(s, concept.id)
            block = next(b for b in blocks if b.id == row.id)
            sel = req.selection
            try:
                if isinstance(sel, SpanSelection):
                    text = check_span(block.body, block.kind, sel)
                    key, details = f"{sel.kind}:{sel.start}:{sel.end}", {
                        "selection_kind": sel.kind, "start": sel.start, "end": sel.end}
                else:
                    text = self._term_text(s, block, concept.id, concept.name, sel.term_id)
                    key, details = f"term:{sel.term_id}", {"selection_kind": "term"}
            except SelectionError as exc:
                raise _selection_error(str(exc)) from None
            context = [b for b in blocks if b.id != block.id and b.kind in ("text", "formula")]
            return Loaded(block, concept.name, text, key, details, context)

    @staticmethod
    def _term_text(s, block: LessonBlockView, concept_id: uuid.UUID, concept_name: str, term_id: str) -> str:
        if block.kind not in ("text", "formula"):
            raise SelectionError("this kind of block cannot be explained")
        if m := _TERM.fullmatch(term_id):
            terms = formula_terms(block.body, block.kind)
            if int(m.group(1)) < len(terms):
                return terms[int(m.group(1))]
        else:
            try:
                wanted = uuid.UUID(term_id)
            except ValueError:
                raise SelectionError("unknown term") from None
            if wanted == concept_id:
                return concept_name
            if wanted in list_prerequisite_ids(s, concept_id):
                named = get_approved_concept(s, wanted)
                if named:
                    return named.name
        raise SelectionError("unknown term")

    def _record(self, student_id: uuid.UUID, req: ExplainRequest, loaded: Loaded) -> None:
        details = {"block_id": loaded.block.id.hex, **loaded.event_details}
        if not isinstance(req.selection, SpanSelection):
            details["term_id"] = req.selection.term_id.replace("-", "")
        with student_session(self._engine, student_id) as s:
            record_events(s, student_id, [
                TextSelected(type="text_selected", concept_id=loaded.block.concept_id, details=details),
                ExplainRequested(type="explain_requested", concept_id=loaded.block.concept_id,
                                 details={"block_id": loaded.block.id.hex, "mode": req.mode, "level": req.level}),
            ])

    @staticmethod
    def _fallback(loaded: Loaded, reason: str) -> ExplainResponse:
        return ExplainResponse(text=loaded.block.body, label=LABEL_REVIEWED, source_block_ids=[loaded.block.id],
                               fallback=True, reason=reason)  # type: ignore[arg-type]

    @staticmethod
    def _answer(text: str, sources: list[uuid.UUID], from_cache: bool) -> ExplainResponse:
        text = text.strip()[:MAX_ANSWER_CHARS]
        # Numbers are not checked here (the content pipeline does that), so the label says AI-written, nothing more.
        return ExplainResponse(text=text, label=LABEL_AI, source_block_ids=sources, from_cache=from_cache,
                               has_numbers=any(ch.isdigit() for ch in text))

    # ---- the pipeline ---------------------------------------------------------------------

    async def explain(self, student_id: uuid.UUID, req: ExplainRequest) -> ExplainResponse:
        loaded = await run_in_threadpool(self._load, req)
        await run_in_threadpool(self._record, student_id, req, loaded)

        built = build_prompt(
            loaded.concept_name, SourceBlock(loaded.block.id, loaded.block.kind, loaded.block.body),
            [SourceBlock(b.id, b.kind, b.body) for b in loaded.context],
            selected_text=loaded.selected_text, mode=req.mode, level=req.level,
        )
        key = ExplainCacheKey(loaded.block.concept_id, loaded.block.id, loaded.block.version, req.level,
                              "default" if req.mode == "explain" else req.mode, loaded.selection_key)
        cached = await run_in_threadpool(self._cache.get, key)
        if cached is not None:
            return self._answer(cached.text, built.source_block_ids, from_cache=True)

        try:
            ensure_no_personal_data(built.system, built.prompt)  # before the limit is used
            if self._client is None:
                raise RuntimeError("no AI client is configured")
            anon = self.anon_id(student_id)
            await run_in_threadpool(self._gate.acquire, anon, "explain")
            result = await self._client.generate_text(
                built.prompt, purpose="explain", anon_id=anon, tier=ModelTier.MAIN, system=built.system)
            if not result.text.strip():
                raise RuntimeError("empty answer")
        except (LimitReached, RateLimited) as exc:
            log.info("explain fallback: limit (%s)", type(exc).__name__)
            return self._fallback(loaded, "limit")
        except Exception as exc:  # noqa: BLE001  any AI failure, including the privacy guard, ends as the written lesson
            log.warning("explain fallback: unavailable (%s, status %s)", type(exc).__name__, getattr(exc, "status", None))
            return self._fallback(loaded, "unavailable")

        answer = self._answer(result.text, built.source_block_ids, from_cache=False)
        await run_in_threadpool(self._cache.put, key, answer.text, result.usage.model)
        return answer


def build_service(engine: Engine, env: Mapping[str, str] | None = None) -> ExplainService:
    """The service as the app runs it: settings from the environment, shared limits and cache in Postgres."""
    env = os.environ if env is None else env
    settings = replace(LLMSettings.from_env(env), timeout_seconds=45.0,
                       retry=RetryPolicy(attempts=2, base_delay=2.0))  # a student should not wait long
    client = GeminiClient(settings, sink=DbAiCallSink(engine)) if settings.api_key else None
    gate = LimitGate(store=DbCounterStore(engine), limits=Limits.from_env(env))
    return ExplainService(engine, client, gate, DbExplanationCache(engine),
                          anon_salt=env.get("ANON_ID_SALT") or "studytwin-dev-anon-salt")
