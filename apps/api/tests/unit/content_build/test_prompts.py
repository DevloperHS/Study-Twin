from content_build.chain_maths import APPLICATION, DIFFERENTIATION
from content_build.drafts import BlockDraft, LessonDraft, OptionDraft, QuestionDraft, WrongBelief
from content_build.prompts import (
    SYSTEM_WRITER,
    blind_prompt,
    lesson_prompt,
    overview_prompt,
    questions_prompt,
    rewrite_prompt,
)

CHAIN = DIFFERENTIATION.concepts[4]
assert CHAIN.id == "maths.diff.chain-rule"


def lesson():
    return LessonDraft(blocks=[BlockDraft(kind="text", body="A tank fills while a gardener watches.", formula_terms=[]),
                               BlockDraft(kind="formula", body=r"\frac{dy}{dx}", formula_terms=[r"\frac{dy}{dx}"])])


def question():
    return QuestionDraft(
        purpose="A", scenario="A drone climbs.", prompt="Which?",
        options=[OptionDraft(id=i, text=f"opt {i}") for i in "abcd"], correct=["b"],
        wrong_beliefs=[WrongBelief(option=o, belief_name="SECRET-BELIEF", belief_description="") for o in "acd"],
        explanation="SECRET-EXPLANATION", claims=[])


def test_writer_system_prompt_demands_original_wording():
    assert "original" in SYSTEM_WRITER.lower()
    assert "never copy" in SYSTEM_WRITER.lower()


def test_prompts_are_deterministic_so_the_disk_cache_can_hit():
    assert lesson_prompt(DIFFERENTIATION, CHAIN, ["Basic rules"]) == lesson_prompt(DIFFERENTIATION, CHAIN, ["Basic rules"])


def test_overview_prompt_names_the_chapter_and_its_concepts():
    p = overview_prompt(APPLICATION)
    assert "Application of Derivatives" in p
    assert all(c.name in p for c in APPLICATION.concepts)


def test_lesson_prompt_asks_fundamentals_first_katex_and_small_blocks():
    p = lesson_prompt(DIFFERENTIATION, CHAIN, ["Power, constant multiple and sum rules"])
    for needle in ("fundamentals", "advanced", "KaTeX", "formula_terms", CHAIN.name, "Power, constant multiple"):
        assert needle in p


def test_questions_prompt_carries_the_abc_rules_and_the_lesson():
    p = questions_prompt(DIFFERENTIATION, CHAIN, lesson())
    for needle in ("MCQ", "MSQ", "transfer", "misconception", "wrong belief", "claims", "A tank fills", "never reuse"):
        assert needle.lower() in p.lower(), needle


def test_computational_concepts_must_carry_claims_in_the_prompt():
    assert "every option" in questions_prompt(DIFFERENTIATION, CHAIN, lesson()).lower()


def test_blind_prompt_has_the_question_but_never_the_key_beliefs_or_explanation():
    p = blind_prompt([question()])
    assert "A drone climbs." in p and "opt b" in p
    for secret in ("SECRET-BELIEF", "SECRET-EXPLANATION", "correct"):
        assert secret not in p


def test_rewrite_prompt_lists_the_problems_and_not_the_checkers_answer():
    p = rewrite_prompt(CHAIN, [question()], {"A": ["the key and the claim disagree"]})
    assert "the key and the claim disagree" in p and "A drone climbs." in p
