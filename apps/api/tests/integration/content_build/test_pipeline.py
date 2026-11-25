"""Whole pipeline on real temp folders, real checks, the real validator. The only stand-in is the model provider
(the external service), which plays scripted replies; everything the pipeline does with them is real code."""

from __future__ import annotations

import json

import pytest
from content_topic.validate import validate_tree
from llm import JsonResult, ModelTier, RateLimited
from llm.client import Usage

from content_build.drafts import (
    BlindAnswer,
    BlindAnswers,
    BlockDraft,
    LessonDraft,
    OptionDraft,
    OverviewDraft,
    QuestionDraft,
    QuestionsDraft,
    WrongBelief,
)
from content_build.gateway import Gateway
from content_build.pipeline import Pipeline
from content_build.spec import ChapterSpec, ConceptSpec
from content_build.store import BuildLog, JsonStore, ResponseCache

SRC = [{"title": "Ref", "url": None, "note": "reference only"}]
SCENES = {
    "A": "A courier schedules deliveries across a hill town on rainy mornings",
    "B": "A bakery oven warms slowly while the baker prepares trays",
    "C": "Two students compare readings from a borrowed science kit",
}


def concept(cid, prereqs=(), computational=False):
    return ConceptSpec(id=cid, name=cid.upper(), difficulty=2, prerequisites=list(prereqs), sources=SRC, brief="b",
                       computational=computational)


CHAPTER = ChapterSpec(id="one", subject="maths", title="One", leads_to="x",
                      concepts=[concept("m.a"), concept("m.b", ["m.a"]), concept("m.c", ["m.b"])])


def draft(purpose, tag="", correct=None, claims=None, scene=None):
    n = 4 if purpose == "A" else 5
    ids = "abcde"[:n]
    correct = correct or (["b"] if purpose == "A" else ["a", "c"])
    wrong = [i for i in ids if i not in correct]
    return QuestionDraft(
        purpose=purpose, scenario=f"{scene or SCENES[purpose]} {tag}", prompt="Select the right option.",
        options=[OptionDraft(id=i, text=f"option {i} {purpose} {tag}") for i in ids], correct=correct,
        wrong_beliefs=[WrongBelief(option=o, belief_name=f"belief {o}", belief_description="d") for o in wrong],
        explanation="Because.", claims=claims or [])


def questions(tag="", **over):
    return QuestionsDraft(questions=[over.get(p) or draft(p, tag) for p in "ABC"])


LESSON = LessonDraft(blocks=[BlockDraft(kind="text", body=f"Block {i} about $x^2$.", formula_terms=["x^2"])
                             for i in range(6)])
OVERVIEW = OverviewDraft(covers="c", why_it_matters="w", leads_to="l")


class FakeGemini:
    """Scripted stand-in for the model provider."""

    def __init__(self, questions_replies=(), rewrite_replies=(), blind_replies=(), fail_after=None, models=None):
        self.models = models or {}  # tier -> model name that answers (default fake-<tier>)
        self.raises: dict[str, Exception] = {}  # kind -> an error to raise once
        self.q, self.rw, self.bl = list(questions_replies), list(rewrite_replies), list(blind_replies)
        self.calls: list[tuple[str, str]] = []
        self.fail_after = fail_after  # after this many calls every call is a 429
        self.keys: dict[str, list[str]] = {}

    async def generate_json(self, prompt, schema, *, purpose, anon_id, tier=ModelTier.MAIN, system=None):
        if self.fail_after is not None and len(self.calls) >= self.fail_after:
            self.calls.append((tier.value, "429"))
            raise RateLimited("quota", attempts=4)
        kind = ("overview" if "overview card" in prompt else "lesson" if "Write the lesson" in prompt
                else "questions" if "Write the topic test" in prompt else "rewrite" if "Rewrite ONLY" in prompt
                else "blind")
        self.calls.append((tier.value, kind))
        if self.raises.get(kind):
            raise self.raises.pop(kind)
        if kind == "overview":
            data = OVERVIEW
        elif kind == "lesson":
            data = LESSON
        elif kind == "questions":
            data = self.q.pop(0)
            self.keys = {x.purpose: x.correct for x in data.questions}
        elif kind == "rewrite":
            data = self.rw.pop(0)
            self.keys.update({x.purpose: x.correct for x in data.questions})
        else:
            reply = self.bl.pop(0)
            letters = [p for p in "ABC" if f"Question {p} [" in prompt]
            data = BlindAnswers(answers=[
                BlindAnswer(question=p, working="w", selected=reply.get(p, self.keys[p])) for p in letters])
        return JsonResult(data=data, usage=Usage(model=self.models.get(tier.value, f"fake-{tier.value}")))


@pytest.fixture
def env(tmp_path):
    class Env:
        root = tmp_path / "content"
        checkpoints = tmp_path / "cp"
        cache = tmp_path / "cache"
        log = tmp_path / "log.jsonl"
        state = tmp_path / "STATE.md"

        def pipeline(self, provider, chapters=(CHAPTER,)):
            async def no_sleep(_):
                pass

            gw = Gateway(provider, ResponseCache(self.cache), model_for=lambda t: f"fake-{t.value}",
                         sleep=no_sleep, min_interval=0, minute_wait=0)
            return Pipeline(list(chapters), gw, JsonStore(self.checkpoints), BuildLog(self.log), self.root, self.state)

        def events(self):
            return [json.loads(x) for x in self.log.read_text().splitlines()] if self.log.exists() else []

    return Env()


async def test_happy_path_writes_valid_checks_passed_content(env):
    provider = FakeGemini([questions(f"t{i}") for i in range(3)], blind_replies=[{}] * 3)
    result = await env.pipeline(provider).run()
    assert result.stopped == "complete" and result.done == ["m.a", "m.b", "m.c"]
    assert validate_tree(env.root) == []
    # 1 overview + 3 lessons + 3 question calls on MAIN, 3 blind checks on CHECK: nothing extra
    assert [t for t, _ in provider.calls].count("main") == 7 and [t for t, _ in provider.calls].count("check") == 3
    assert result.kept == 9 and result.dropped == 0 and result.drafted == 9
    assert {e["outcome"] for e in env.events() if e.get("step") == "blind_check_1"} == {"keep"}


async def test_a_code_check_failure_gets_one_rewrite_then_is_kept(env):
    from content_build.drafts import Claim

    wrong_claim = Claim(option="b", kind="value", expr="x**2", var="x", claimed="5", at="x=2", order=0,
                        tolerance=0.0, unit="")  # b is keyed correct but x**2 at 2 is 4
    bad_a = draft("A", "t", claims=[wrong_claim])
    good_a = draft("A", "t2", claims=[wrong_claim.model_copy(update={"claimed": "4"})])
    chapter = ChapterSpec(id="one", subject="maths", title="One", leads_to="x", concepts=[concept("m.a")])
    provider = FakeGemini([questions("t", A=bad_a)], rewrite_replies=[QuestionsDraft(questions=[good_a])],
                          blind_replies=[{}])
    result = await env.pipeline(provider, [chapter]).run()
    assert result.done == ["m.a"] and result.dropped == 0
    assert [k for _, k in provider.calls].count("rewrite") == 1
    assert any(e["step"] == "code_check" and e["outcome"] == "rewrite" and e["question"] == "A" for e in env.events())


async def test_a_code_check_failure_that_survives_the_rewrite_is_dropped_and_the_concept_held(env):
    from content_build.drafts import Claim

    bad = Claim(option="b", kind="value", expr="x**2", var="x", claimed="5", at="x=2", order=0, tolerance=0.0, unit="")
    bad_a = draft("A", "t", claims=[bad])
    chapter = ChapterSpec(id="one", subject="maths", title="One", leads_to="x", concepts=[concept("m.a")])
    provider = FakeGemini([questions("t", A=bad_a)], rewrite_replies=[QuestionsDraft(questions=[bad_a])],
                          blind_replies=[{}])
    result = await env.pipeline(provider, [chapter]).run()
    assert result.done == [] and result.held == ["m.a"] and result.dropped == 1
    assert not env.root.exists()  # nothing to write: the validator needs A, B and C
    assert any(e["outcome"] == "drop" and e["question"] == "A" for e in env.events())


async def test_blind_disagreement_rewrites_once_and_a_second_agreement_keeps_it(env):
    chapter = ChapterSpec(id="one", subject="maths", title="One", leads_to="x", concepts=[concept("m.a")])
    fixed_b = draft("B", "fixed", correct=["a", "d"])
    provider = FakeGemini([questions("t")], rewrite_replies=[QuestionsDraft(questions=[fixed_b])],
                          blind_replies=[{"B": ["a", "b"]}, {}])  # round 1 disagrees on B, round 2 agrees
    result = await env.pipeline(provider, [chapter]).run()
    assert result.done == ["m.a"] and result.kept == 3 and result.dropped == 0
    steps = [(e["step"], e["question"], e["outcome"]) for e in env.events() if e.get("question") in ("B",)]
    assert ("blind_check_1", "B", "rewrite") in steps and ("blind_check_2", "B", "keep") in steps
    assert validate_tree(env.root) == []


async def test_blind_disagreement_after_the_rewrite_drops_the_question(env):
    chapter = ChapterSpec(id="one", subject="maths", title="One", leads_to="x", concepts=[concept("m.a")])
    provider = FakeGemini([questions("t")], rewrite_replies=[QuestionsDraft(questions=[draft("C", "again")])],
                          blind_replies=[{"C": ["b"]}, {"C": ["b"]}])
    result = await env.pipeline(provider, [chapter]).run()
    assert result.held == ["m.a"] and result.dropped == 1 and result.kept == 2
    assert [k for _, k in provider.calls].count("rewrite") == 1  # one rewrite only
    assert any(e["step"] == "blind_check_2" and e["outcome"] == "drop" and e["question"] == "C" for e in env.events())


async def test_quota_stop_writes_state_and_a_second_run_resumes_without_repeating_work(env):
    first = FakeGemini([questions(f"t{i}") for i in range(3)], blind_replies=[{}] * 3, fail_after=5)
    pipeline = env.pipeline(first)
    result = await pipeline.run()
    # overview, lesson, questions, blind for m.a = 4 calls (one cached-free sequence), then the 5th call (lesson b) ok,
    # the 6th is a 429 twice: stopped
    assert result.stopped.startswith("quota") and result.done == ["m.a"] and result.remaining == ["m.b", "m.c"]
    state = env.state.read_text()
    assert "m.b" in state and "m.c" in state and "resume" in state.lower()
    assert validate_tree(env.root) == []  # what finished is already on disk and valid

    second = FakeGemini([questions("t1"), questions("t2")], blind_replies=[{}] * 2)
    result2 = await env.pipeline(second).run()
    assert result2.stopped == "complete" and result2.done == ["m.a", "m.b", "m.c"]
    # m.a and the overview were not asked for again; the lesson for m.b came from the disk cache, only m.c's was asked
    kinds = [k for _, k in second.calls]
    assert kinds.count("overview") == 0 and kinds.count("lesson") == 1
    assert validate_tree(env.root) == []


async def test_a_checker_that_is_the_writer_model_is_not_independent_so_the_run_stops(env):
    # the check model was overloaded and the client fell back to the very model that wrote the question
    provider = FakeGemini([questions("t")], blind_replies=[{}], models={"check": "fake-main"})
    result = await env.pipeline(provider).run()
    assert result.stopped.startswith("check model") and result.done == [] and result.remaining[0] == "m.a"
    assert not env.root.exists()
    assert not (env.checkpoints / "m.a.json").exists()  # not checkpointed: it will be checked again later


async def test_an_unusable_concept_is_reported_and_the_run_goes_on_to_the_next(env):
    from llm.errors import PrivacyViolation

    provider = FakeGemini([questions("t1"), questions("t2"), questions("t3")], blind_replies=[{}] * 3)
    provider.raises["lesson"] = PrivacyViolation("phone")  # the first lesson request is refused
    result = await env.pipeline(provider).run()
    assert result.failed == ["m.a"] and result.stopped == "complete"
    assert result.done == ["m.b", "m.c"] and result.remaining == ["m.a"]  # m.a is tried again next run
    assert "failed this run" in env.state.read_text()


async def test_the_pipeline_never_writes_approved(env):
    provider = FakeGemini([questions(f"t{i}") for i in range(3)], blind_replies=[{}] * 3)
    await env.pipeline(provider).run()
    for path in env.root.rglob("*.json"):
        text = path.read_text()
        assert '"status": "approved"' not in text and '"approved_by": "' not in text


async def test_the_key_never_reaches_the_cache_or_the_log(env, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "super-secret-key-value")
    provider = FakeGemini([questions(f"t{i}") for i in range(3)], blind_replies=[{}] * 3)
    await env.pipeline(provider).run()
    for folder in (env.cache, env.checkpoints, env.root):
        for path in folder.rglob("*"):
            if path.is_file():
                assert "super-secret-key-value" not in path.read_text(encoding="utf-8")
    assert "super-secret-key-value" not in env.log.read_text()
