"""One concept at a time: lesson, questions, code checks, blind check, with a checkpoint after each concept."""

from __future__ import annotations

from pathlib import Path

from content_build.assemble import write_chapters
from content_build.blind import compare, next_step
from content_build.checks import lesson_problems, question_problems, scenarios_problems
from content_build.drafts import (
    BlindAnswers,
    LessonDraft,
    OverviewDraft,
    QuestionDraft,
    QuestionsDraft,
)
from content_build.gateway import Gateway, QuotaExhausted
from content_build.prompts import (
    SYSTEM_CHECKER,
    SYSTEM_WRITER,
    blind_prompt,
    lesson_prompt,
    overview_prompt,
    questions_prompt,
    rewrite_prompt,
)
from content_build.records import ConceptRecord, Decision
from content_build.spec import ChapterSpec, ConceptSpec, concept_index, ordered_concepts
from content_build.state import RunResult, render_state
from content_build.store import BuildLog, JsonStore
from llm import LLMError, ModelTier
from llm.errors import LLMBadResponse, PrivacyViolation

PURPOSES = "ABC"
DISAGREEMENT = ("an independent solver, working without the key, chose different options; re-solve the question "
                "carefully, check every option on its own, then fix the key or make the wording unambiguous")


class CheckNotIndependent(Exception):
    """The blind check was answered by the same model that wrote the question (the check model was unavailable)."""

    def __init__(self, model: str) -> None:
        super().__init__(f"the blind check was answered by {model}, the model that wrote the questions")


class Pipeline:
    def __init__(self, chapters: list[ChapterSpec], gateway: Gateway, store: JsonStore, log: BuildLog,
                 content_root: Path, state_path: Path) -> None:
        self._chapters, self._gw, self._store, self._log = chapters, gateway, store, log
        self._root, self._state_path = Path(content_root), Path(state_path)

    # ---- one concept ------------------------------------------------------------------------------------------

    def _decide(self, record_decisions: list[Decision], concept: str, question: str, step: str, outcome: str,
                detail: str = "") -> None:
        record_decisions.append(Decision(question=question, step=step, outcome=outcome, detail=detail))
        self._log.append({"concept": concept, "question": question, "step": step, "outcome": outcome,
                          "detail": detail})

    @staticmethod
    def _code_problems(current: dict[str, QuestionDraft], spec: ConceptSpec) -> dict[str, list[str]]:
        problems: dict[str, list[str]] = {}
        for p in PURPOSES:
            if p not in current:
                problems[p] = ["the question is missing; write it"]
            else:
                found = question_problems(current[p], spec.computational)
                if found:
                    problems[p] = found
        for p, msgs in scenarios_problems([current[p] for p in PURPOSES if p in current]).items():
            problems.setdefault(p, []).extend(msgs)
        return problems

    async def _rewrite(self, spec: ConceptSpec, current: dict[str, QuestionDraft],
                       problems: dict[str, list[str]]) -> dict[str, QuestionDraft]:
        reply = await self._gw.json(
            rewrite_prompt(spec, [current[p] for p in problems if p in current], problems),
            QuestionsDraft, tier=ModelTier.MAIN, purpose="content-rewrite", system=SYSTEM_WRITER)
        return {q.purpose: q for q in reply.questions if q.purpose in problems}

    async def build_concept(self, chapter: ChapterSpec, spec: ConceptSpec) -> ConceptRecord:
        decisions: list[Decision] = []
        decide = lambda *a, **k: self._decide(decisions, spec.id, *a, **k)
        index = concept_index(self._chapters)
        prereq_names = [index[p][1].name for p in spec.prerequisites if p in index]
        base = ConceptRecord(concept=spec.id, chapter=chapter.id, state="held", decisions=decisions)

        lesson = await self._gw.json(lesson_prompt(chapter, spec, prereq_names), LessonDraft, tier=ModelTier.MAIN,
                                     purpose="content-lesson", system=SYSTEM_WRITER)
        found = lesson_problems(lesson)
        if found:
            decide("-", "lesson", "fail", "; ".join(found))
            return base.model_copy(update={"reason": "lesson did not meet the format: " + "; ".join(found)})
        decide("-", "lesson", "pass", f"{len(lesson.blocks)} blocks")

        drafted = await self._gw.json(questions_prompt(chapter, spec, lesson), QuestionsDraft, tier=ModelTier.MAIN,
                                      purpose="content-questions", system=SYSTEM_WRITER)
        current: dict[str, QuestionDraft] = {}
        for q in drafted.questions:
            current.setdefault(q.purpose, q)
        count = len(current)

        # 1. code checks, one rewrite for what fails
        problems = self._code_problems(current, spec)
        if problems:
            for p, msgs in problems.items():
                decide(p, "code_check", "rewrite", "; ".join(msgs))
            current.update(await self._rewrite(spec, current, problems))
            after = self._code_problems(current, spec)
            for p in problems:
                if p in after:
                    decide(p, "code_check", "drop", "; ".join(after[p]))
                    current.pop(p, None)
                else:
                    decide(p, "code_check", "pass", "fixed by the rewrite")
        for p in current:
            if p not in problems:
                decide(p, "code_check", "pass")

        # 2. blind check, round 1
        kept = await self._blind_round(current, 1, decide)
        retry = [p for p in current if p not in kept]
        if retry:
            rewritten = await self._rewrite(spec, current, {p: [DISAGREEMENT] for p in retry})
            fresh: dict[str, QuestionDraft] = {}
            for p in retry:
                new = rewritten.get(p)
                bad = self._code_problems({**kept, p: new}, spec).get(p) if new else ["no rewrite returned"]
                if bad:
                    decide(p, "blind_check_2", "drop", "rewrite failed the code checks: " + "; ".join(bad))
                else:
                    fresh[p] = new
            if fresh:  # 3. blind check, round 2, only the rewritten questions
                kept.update(await self._blind_round(fresh, 2, decide))
        final = {p: kept[p] for p in PURPOSES if p in kept}
        dropped = [p for p in PURPOSES if p not in final]
        record = base.model_copy(update={"lesson": lesson, "questions": list(final.values()), "drafted": count,
                                         "dropped": dropped})
        if dropped:
            return record.model_copy(update={"reason": "dropped by the checks: " + ", ".join(dropped)})
        return record.model_copy(update={"state": "done"})

    async def _blind_round(self, current: dict[str, QuestionDraft], round_number: int,
                           decide) -> dict[str, QuestionDraft]:
        """Ask the checker (one call for all given questions); return the questions it agreed with."""
        if not current:
            return {}
        ordered = [current[p] for p in PURPOSES if p in current]
        answers = await self._gw.json(blind_prompt(ordered), BlindAnswers, tier=ModelTier.CHECK,
                                      purpose="content-blind-check", system=SYSTEM_CHECKER)
        checker, writer = self._gw.last_model.get("check"), self._gw.last_model.get("main")
        if checker is not None and checker == writer:
            raise CheckNotIndependent(checker)
        kept: dict[str, QuestionDraft] = {}
        for p, verdict in compare(ordered, answers).items():
            step = next_step(round_number=round_number, agrees=verdict.agrees)
            decide(p, f"blind_check_{round_number}", step, f"key {verdict.expected}, checker {verdict.got}")
            if step == "keep":
                kept[p] = current[p]
        return kept

    # ---- the whole chain --------------------------------------------------------------------------------------

    def _records(self) -> tuple[dict[str, ConceptRecord], dict[str, OverviewDraft]]:
        records, overviews = {}, {}
        for name in self._store.names():
            if name.startswith("overview-"):
                overviews[name.removeprefix("overview-")] = self._store.load(name, OverviewDraft)
            elif (record := self._store.load(name, ConceptRecord)) is not None:
                records[name] = record
        return records, {k: v for k, v in overviews.items() if v is not None}

    def write_output(self) -> list[Path]:
        records, overviews = self._records()
        return write_chapters(self._root, self._chapters, overviews, records)

    def _finish(self, result: RunResult, failed: list[str]) -> RunResult:
        records, _ = self._records()
        result.done = [c.id for _, c in ordered_concepts(self._chapters) if c.id in records and records[c.id].state == "done"]
        result.held = [c.id for _, c in ordered_concepts(self._chapters) if c.id in records and records[c.id].state == "held"]
        result.remaining = [c.id for _, c in ordered_concepts(self._chapters) if c.id not in records]
        result.failed = failed
        result.drafted = sum(r.drafted for r in records.values())
        result.kept = sum(len(r.questions) for r in records.values())
        result.dropped = sum(len(r.dropped) for r in records.values())
        result.calls, result.cache_hits = dict(self._gw.calls), self._gw.cache_hits
        self.write_output()
        self._state_path.write_text(render_state(self._chapters, records, result), encoding="utf-8")
        return result

    async def run(self) -> RunResult:
        """Build every concept without a checkpoint. Stops cleanly when the quota is used up."""
        result, failed = RunResult(), []
        try:
            for chapter, spec in ordered_concepts(self._chapters):
                if self._store.load(spec.id, ConceptRecord) is not None:
                    continue
                if self._store.load(f"overview-{chapter.id}", OverviewDraft) is None:
                    overview = await self._gw.json(overview_prompt(chapter), OverviewDraft, tier=ModelTier.MAIN,
                                                   purpose="content-overview", system=SYSTEM_WRITER)
                    self._store.save(f"overview-{chapter.id}", overview)
                try:
                    record = await self.build_concept(chapter, spec)
                except (LLMBadResponse, PrivacyViolation) as exc:  # this concept's text is unusable; go on to the next
                    failed.append(spec.id)
                    self._log.append({"concept": spec.id, "step": "reply", "outcome": "fail", "detail": str(exc)})
                    continue
                self._store.save(spec.id, record)  # checkpoint after every concept
                self._log.append({"concept": spec.id, "step": "concept", "outcome": record.state,
                                  "detail": record.reason})
                self.write_output()
        except QuotaExhausted as quota:
            result.stopped = f"quota: {quota.tier}"
            self._log.append({"step": "run", "outcome": "stopped", "detail": result.stopped})
        except CheckNotIndependent as exc:
            result.stopped = "check model unavailable: its reply came from the writer model, so it was not independent"
            self._log.append({"step": "run", "outcome": "stopped", "detail": str(exc)})
        except LLMError as exc:
            result.stopped = f"error: {type(exc).__name__}"
            self._log.append({"step": "run", "outcome": "stopped", "detail": result.stopped})
        return self._finish(result, failed)
