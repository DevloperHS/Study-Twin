"""Prompt builders, one per step. Plain functions of their inputs, so the same request hashes to the same cache key."""

from __future__ import annotations

import json

from content_build.drafts import LessonDraft, QuestionDraft
from content_build.spec import ChapterSpec, ConceptSpec

SYSTEM_WRITER = (
    "You write study material for Indian students in Class 11 and 12 preparing for JEE. "
    "Everything you write is original: use your own words and your own examples and numbers. "
    "Never copy or closely paraphrase any textbook, coaching note or question bank. "
    "Be accurate, plain and short. Use Indian everyday settings where natural (rupees, cricket, trains, markets, "
    "monsoon, auto-rickshaws) but never a person's real name. Maths inside text is LaTeX between single dollar signs "
    "and must render in KaTeX."
)

SYSTEM_CHECKER = (
    "You are a careful maths teacher checking exam questions. Solve each question yourself from scratch, "
    "step by step, and report which options you would select."
)

_LESSON_FORMAT = (
    'Reply as JSON: {"blocks": [{"kind": "text" or "formula", "body": "...", "formula_terms": ["..."]}]}.'
)


def _names(chapter: ChapterSpec, ids: list[str]) -> str:
    return ", ".join(ids) if ids else "none"


def overview_prompt(chapter: ChapterSpec) -> str:
    concepts = "\n".join(f"- {c.name}" for c in chapter.concepts)
    return (
        f"Write the chapter overview card for the chapter \"{chapter.title}\" ({chapter.subject}).\n"
        f"Concepts in the chapter, in teaching order:\n{concepts}\n"
        f"What it leads to (pointer for you): {chapter.leads_to}\n\n"
        "Return three fields, each one to three plain sentences for a Class 11/12 student:\n"
        "- covers: what the chapter covers.\n"
        "- why_it_matters: why it matters for JEE and beyond.\n"
        "- leads_to: what comes next and which idea from this chapter returns there.\n"
        "Use no formulas. Do not copy any book's chapter introduction."
    )


def lesson_prompt(chapter: ChapterSpec, concept: ConceptSpec, prerequisite_names: list[str]) -> str:
    return (
        f"Write the lesson for the concept \"{concept.name}\" in the chapter \"{chapter.title}\".\n"
        f"Difficulty (1 easy to 5 hard): {concept.difficulty}.\n"
        f"Students already know: {', '.join(prerequisite_names) if prerequisite_names else 'nothing from this subject'}.\n"
        f"What the concept covers (pointer for you, not text to copy): {concept.brief}\n\n"
        "Structure: 6 to 9 small blocks, in teaching order. Put the fundamentals first (the idea in plain words, "
        "the definition or rule, one fully worked example in a real-world setting), then the advanced part "
        "(harder patterns, common slips, how the idea is used later). Say in the worked example block which "
        "real-world setting it uses.\n"
        "Rules:\n"
        "- Each block is at most 90 words. A \"text\" block is plain prose with inline maths as $...$ (KaTeX). "
        "A \"formula\" block's body is only the LaTeX of one formula, with no dollar signs.\n"
        "- formula_terms lists every LaTeX formula used in the block as a separate string (empty list if none).\n"
        "- Use only KaTeX-supported LaTeX (\\frac, \\sin, \\ln, \\sqrt, ^, _, \\cdot, \\,). No \\newcommand, no \\text{} tricks.\n"
        "- Every number and derivative you state must be correct.\n"
        "- Original wording and original examples only.\n"
        f"{_LESSON_FORMAT}"
    )


def _lesson_text(lesson: LessonDraft) -> str:
    return "\n".join(f"[{i + 1}] {b.body}" for i, b in enumerate(lesson.blocks))


QUESTION_SHAPE = (
    '{"questions": [{"purpose": "A", "scenario": "...", "prompt": "...", '
    '"options": [{"id": "a", "text": "..."}], "correct": ["b"], '
    '"wrong_beliefs": [{"option": "a", "belief_name": "...", "belief_description": "..."}], '
    '"explanation": "...", "claims": [{"option": "b", "kind": "value", "expr": "...", "var": "x", "claimed": "...", '
    '"at": "x=2", "order": 0, "tolerance": 0, "unit": ""}]}]}'
)

_THREE = (
    "Write exactly three questions, purposes \"A\", \"B\", \"C\", in that order, each in its own different real-world "
    "setting. The three settings, and the lesson's worked example setting, must never reuse the same scenario.\n"
)

_QUESTION_RULES = (
    "- A (transfer, MCQ): 4 options with ids a, b, c, d and exactly ONE correct option. A fresh real-world case "
    "from a different setting than the lesson's example: can the student use the idea in a new situation?\n"
    "- B (true grasp, MSQ): 5 options with ids a to e, between 1 and 4 correct. Cause and effect: what happens or "
    "changes if something changes, or which statements must be true. Tests why it works.\n"
    "- C (misconception, MSQ): 5 options with ids a to e, between 1 and 3 correct. The wrong options are the named "
    "wrong beliefs students commonly hold about this concept, written the way a student would believe them.\n"
    "Fields: scenario is only the situation (2 to 4 sentences, no question). prompt is what is asked "
    "(for B and C say 'select all that apply').\n"
    "wrong_beliefs: one entry for EVERY wrong option (never for a correct option): option id, a short "
    "belief_name (a noun phrase such as 'derivative of a product is the product of derivatives'; use the identical "
    "name when two options show the same belief), and a one sentence belief_description.\n"
    "explanation: why the correct options are correct, 2 to 4 sentences, for a student who got it wrong.\n"
    "claims: code re-computes numbers, equations and units, so for every option whose text states a derivative, an "
    "equation, a number, stationary points or a quantity with units, add one claim about that option (option = its "
    "id). The option is correct if and only if its claim is TRUE, so a wrong option must carry a claim that is FALSE "
    "and a correct option a claim that is TRUE. Kinds:\n"
    "  derivative: expr, var, claimed (d^order/dvar^order of expr equals claimed; order 0 means 1)\n"
    "  equal: expr, claimed (two expressions are identical)\n"
    "  value: expr, claimed (a number), at like \"x=2, y=3\", optional order (derivative order, else 0), tolerance\n"
    "  critical_points: expr, var, claimed (comma separated list: the real solutions of d(expr)/dvar = 0)\n"
    "  units: expr like \"3 meter/second * 2 second\", claimed like \"6 meter\" (pint unit names)\n"
    "Expression syntax: x**2 or x^2, write products with *, functions sin cos tan exp log (natural log, also ln) "
    "sqrt, pi, e (Euler's number; never use e as a variable). Single letter variables only. Use \"\" for unused text "
    "fields and 0 for unused numbers. If the answer is a single number the student must find, add one claim with "
    "option \"\" (empty) of kind value giving it, with its unit in unit.\n"
    "Options that are pure reasoning need no claim. Options must be short (under 25 words) and similar in length."
)


def questions_prompt(chapter: ChapterSpec, concept: ConceptSpec, lesson: LessonDraft) -> str:
    computed = (
        "This concept is computational: the A question MUST carry claims for every option that states a result."
        if concept.computational
        else "This concept is mostly conceptual; add claims only where an option states a computable result."
    )
    return (
        f"Write the topic test for the concept \"{concept.name}\" in the chapter \"{chapter.title}\" "
        f"(difficulty {concept.difficulty} of 5).\n"
        f"Lesson the student has just read (do not reuse its settings or numbers):\n{_lesson_text(lesson)}\n\n"
        f"{_THREE}{_QUESTION_RULES}\n{computed}\n"
        f"Reply as JSON in this shape: {QUESTION_SHAPE}"
    )


def blind_prompt(questions: list[QuestionDraft]) -> str:
    """The checker sees scenario, prompt and options. No key, no beliefs, no explanation, no claims."""
    parts = []
    for q in questions:
        kind = "single answer (exactly one option is right)" if q.purpose == "A" else "multiple select (one or more options are right)"
        options = "\n".join(f"  {o.id}) {o.text}" for o in q.options)
        parts.append(f"Question {q.purpose} [{kind}]\n{q.scenario}\n{q.prompt}\n{options}")
    return (
        "Solve each question below yourself. Work it out step by step, then select every option you judge "
        "to be right. Do not guess; check each option on its own.\n\n"
        + "\n\n".join(parts)
        + '\n\nReply as JSON: {"answers": [{"question": "A", "working": "short working", "selected": ["b"]}]} '
        "with one entry per question."
    )


def rewrite_prompt(concept: ConceptSpec, questions: list[QuestionDraft], problems: dict[str, list[str]]) -> str:
    """Rewrite named questions. The problems are plain statements; the checker's own answer is not shown."""
    broken = [q for q in questions if q.purpose in problems]
    issues = "\n".join(f"- Question {p}: {'; '.join(msgs)}" for p, msgs in problems.items())
    return (
        f"These exam questions for the concept \"{concept.name}\" have problems. Rewrite ONLY the listed questions "
        "so that they are correct, unambiguous and follow every rule, keeping each question's purpose letter and "
        "its real-world setting where possible. Fix the options, the key, the wrong beliefs and the claims so they "
        "agree with each other and with the real maths.\n\n"
        f"Problems found:\n{issues}\n\n"
        f"Questions to rewrite:\n{json.dumps([q.model_dump() for q in broken], indent=1)}\n\n"
        f"{_QUESTION_RULES}\n"
        'Return only the rewritten questions, as JSON: {"questions": [...]} in the same shape as before.'
    )
