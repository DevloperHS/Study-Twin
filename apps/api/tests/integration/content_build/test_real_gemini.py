"""Real Gemini calls (two in total). Run only when a key is in the repo-root .env. Free tier is tiny: a quota stop is
a skip, not a failure. Replies go through the same disk cache the real build uses, so nothing is asked twice."""

import os

import pytest
from content_build.blind import compare
from content_build.chain_maths import DIFFERENTIATION
from content_build.cli import PACKAGE
from content_build.drafts import (
    BlindAnswers,
    OptionDraft,
    OverviewDraft,
    QuestionDraft,
    WrongBelief,
)
from content_build.gateway import Gateway, QuotaExhausted
from content_build.prompts import SYSTEM_CHECKER, SYSTEM_WRITER, blind_prompt, overview_prompt
from content_build.store import ResponseCache

from llm import GeminiClient, LLMSettings, ModelTier

ENV = dict(os.environ)  # opt in by exporting GEMINI_API_KEY (the build itself reads the repo-root .env)

pytestmark = [
    pytest.mark.gemini,
    pytest.mark.skipif(not ENV.get("GEMINI_API_KEY"), reason="GEMINI_API_KEY is not set"),
]


@pytest.fixture
async def gateway():
    settings = LLMSettings.from_env(ENV)
    client = GeminiClient(settings)
    yield Gateway(client, ResponseCache(PACKAGE / ".cache" / "responses"), model_for=settings.model_for)
    await client.aclose()


async def test_real_checker_solves_a_question_without_the_key(gateway):
    q = QuestionDraft(
        purpose="A", scenario="A drone's height above a field is h(t) = 3t^2 metres after t seconds.",
        prompt="How fast is the height changing at t = 2 seconds?",
        options=[OptionDraft(id=i, text=t) for i, t in zip("abcd", ["6 m/s", "12 m/s", "3 m/s", "24 m/s"], strict=True)],
        correct=["b"], wrong_beliefs=[WrongBelief(option=o, belief_name=f"n{o}", belief_description="") for o in "acd"],
        explanation="h' = 6t", claims=[])
    try:
        answers = await gateway.json(blind_prompt([q]), BlindAnswers, tier=ModelTier.CHECK,
                                     purpose="content-blind-check", system=SYSTEM_CHECKER)
    except QuotaExhausted:
        pytest.skip("free quota for the check model is used up today")
    assert compare([q], answers)["A"].agrees


async def test_real_writer_returns_an_overview_in_the_requested_json_shape(gateway):
    try:
        overview = await gateway.json(overview_prompt(DIFFERENTIATION), OverviewDraft, tier=ModelTier.MAIN,
                                      purpose="content-overview", system=SYSTEM_WRITER)
    except QuotaExhausted:
        pytest.skip("free quota for the main model is used up today")
    assert len(overview.covers) > 20 and len(overview.why_it_matters) > 20 and len(overview.leads_to) > 20
