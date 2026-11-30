"""Content validator. `uv run python -m content_topic.validate content/` exits 1 when anything is wrong.

Rules are small functions over parsed chapters, so a problem in one file never hides the others.
"""

from __future__ import annotations

import re
import sys
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from pathlib import Path

from content_topic.loader import ChapterBundle, Issue, load_tree, resolve_root
from content_topic.models import PURPOSE_OPTION_COUNT
from content_topic.widgets import (
    CONCEPT_MAP,
    CONCEPT_MAP_PARAMS,
    WIDGET_SCHEMA_DIR,
    check_params,
    load_widget_schemas,
    unsafe_strings,
)

Rule = Callable[[list[ChapterBundle]], Iterable[Issue]]


def find_cycle_members(edges: dict[str, list[str]]) -> set[str]:
    """Nodes that sit on a cycle (a self edge counts). `edges`: node -> its prerequisites.

    Repeatedly drops nodes nothing points to and nodes that point to nothing; what is left is on a cycle
    or between cycles.
    """
    out = {n: {p for p in ps if p in edges} for n, ps in edges.items()}
    inn: dict[str, set[str]] = defaultdict(set)
    for n, ps in out.items():
        for p in ps:
            inn[p].add(n)
    alive = set(edges)
    while True:
        drop = {n for n in alive if n not in out[n] and not (out[n] & alive and inn[n] & alive)}
        if not drop:
            return alive
        alive -= drop


def _norm(text: str) -> str:
    return " ".join(re.sub(r"[^\w\s]", " ", text.casefold()).split())


def _all_concepts(bundles: list[ChapterBundle]) -> dict[str, ChapterBundle]:
    return {c.id: b for b in bundles for c in b.chapter.concepts}


def _items(b: ChapterBundle):
    """Everything with a status: (kind, id, item)."""
    yield "chapter", b.chapter.id, b.chapter
    for c in b.chapter.concepts:
        yield "concept", c.id, c
    for blk in b.lessons.blocks:
        yield "lesson block", blk.id, blk
    for q in b.questions.questions:
        yield "question", q.id, q


def paths_match_ids(bundles):
    for b in bundles:
        ch, d = b.chapter, b.directory
        if (d.name, d.parent.name) != (ch.id, ch.subject):
            yield Issue("path_mismatch", f"folder is {d.parent.name}/{d.name}, file says {ch.subject}/{ch.id}", str(d))
        for name, ref in (("lessons", b.lessons.chapter), ("questions", b.questions.chapter),
                          ("answer_keys", b.keys.chapter)):
            if ref != ch.id:
                yield Issue("path_mismatch", f"{name}.json belongs to chapter {ref!r}", str(d / f"{name}.json"))


def duplicate_ids(bundles):
    spaces = {
        "chapter": [(b.chapter.id, b.chapter.subject) for b in bundles],
        "concept": [c.id for b in bundles for c in b.chapter.concepts],
        "lesson block": [x.id for b in bundles for x in b.lessons.blocks],
        "question": [x.id for b in bundles for x in b.questions.questions],
        "belief": [x.id for b in bundles for x in b.keys.beliefs],
    }
    for kind, ids in spaces.items():
        for item, n in Counter(ids).items():
            if n > 1:
                yield Issue("duplicate_id", f"{kind} id used {n} times", str(item))
    for b in bundles:
        slots = Counter((q.concept, q.purpose) for q in b.questions.questions)
        for (concept, purpose), n in slots.items():
            if n > 1:
                yield Issue("duplicate_id", f"{n} questions {purpose} for one concept", concept)
        for q in b.questions.questions:
            for oid, n in Counter(o.id for o in q.options).items():
                if n > 1:
                    yield Issue("duplicate_id", f"option id {oid!r} used {n} times", q.id)


def sources_present(bundles):
    for b in bundles:
        for c in b.chapter.concepts:
            if not c.sources:
                yield Issue("missing_sources", "concept has no sources", c.id)


def questions_complete(bundles):
    for b in bundles:
        have = {(q.concept, q.purpose) for q in b.questions.questions}
        for c in b.chapter.concepts:
            for purpose in PURPOSE_OPTION_COUNT:
                if (c.id, purpose) not in have:
                    yield Issue("missing_question", f"concept has no question {purpose}", c.id)


def option_counts(bundles):
    for b in bundles:
        for q in b.questions.questions:
            want = PURPOSE_OPTION_COUNT[q.purpose]
            if len(q.options) != want:
                yield Issue("option_count", f"question {q.purpose} needs {want} options, has {len(q.options)}", q.id)


def scenarios_not_reused(bundles):
    for b in bundles:
        seen: dict[tuple[str, str], str] = {}
        for q in b.questions.questions:
            key = (q.concept, _norm(q.scenario))
            if key in seen and seen[key] != q.purpose:
                yield Issue("reused_scenario", f"same scenario as question {seen[key]} of this concept", q.id)
            seen.setdefault(key, q.purpose)


def graph_is_sound(bundles):
    concepts = _all_concepts(bundles)
    edges: dict[str, list[str]] = {}
    for b in bundles:
        for c in b.chapter.concepts:
            edges[c.id] = list(c.prerequisites)
            for p in c.prerequisites:
                if p not in concepts:
                    yield Issue("unknown_concept", f"prerequisite {p!r} does not exist", c.id)
    cyclic = find_cycle_members(edges)
    if cyclic:
        yield Issue("prerequisite_cycle", f"concepts on a cycle: {', '.join(sorted(cyclic))}", min(cyclic))


def references_exist(bundles):
    concepts = _all_concepts(bundles)
    for b in bundles:
        for blk in b.lessons.blocks:
            for ref in (blk.concept, *blk.concept_tags):
                if ref not in concepts:
                    yield Issue("unknown_concept", f"refers to unknown concept {ref!r}", blk.id)
            if blk.kind == "diagram" and not blk.diagram_ref:
                yield Issue("diagram_without_ref", "diagram block needs diagram_ref", blk.id)
        for q in b.questions.questions:
            if q.concept not in concepts:
                yield Issue("unknown_concept", f"refers to unknown concept {q.concept!r}", q.id)
        for belief in b.keys.beliefs:
            if belief.concept not in concepts:
                yield Issue("unknown_concept", f"refers to unknown concept {belief.concept!r}", belief.id)


def approvals_named(bundles):
    for b in bundles:
        for kind, item_id, item in _items(b):
            if item.status == "approved" and not (item.approved_by or "").strip():
                yield Issue("approved_without_reviewer", f"{kind} is approved but has no approved_by", item_id)


def keys_match_questions(bundles):
    for b in bundles:
        questions = {q.id: q for q in b.questions.questions}
        beliefs = {x.id: x for x in b.keys.beliefs}
        keyed = Counter(k.question for k in b.keys.keys)
        for qid in questions.keys() - keyed.keys():
            yield Issue("missing_key", "question has no answer key", qid)
        for qid, n in keyed.items():
            if n > 1:
                yield Issue("duplicate_id", f"{n} answer keys for one question", qid)
        for k in b.keys.keys:
            q = questions.get(k.question)
            if q is None:
                yield Issue("unknown_question", "answer key for a question that does not exist", k.question)
                continue
            yield from _check_key(q, k, beliefs)


def _check_key(q, k, beliefs):
    options = {o.id for o in q.options}
    for oid in {*k.correct, *k.option_beliefs} - options:
        yield Issue("unknown_option", f"option {oid!r} is not in the question", q.id)
    if not k.correct or (q.purpose == "A" and len(set(k.correct)) != 1):
        code = "mcq_needs_one_correct" if q.purpose == "A" else "no_correct_option"
        yield Issue(code, "a question needs exactly one correct option (A) or at least one (B, C)", q.id)
    for oid in options - set(k.correct):
        if oid not in k.option_beliefs:
            yield Issue("wrong_option_without_belief", f"wrong option {oid!r} has no named wrong belief", q.id)
    for oid, belief_id in k.option_beliefs.items():
        if oid in k.correct:
            yield Issue("correct_option_has_belief", f"correct option {oid!r} is linked to a wrong belief", q.id)
        if belief_id not in beliefs:
            yield Issue("unknown_belief", f"belief {belief_id!r} is not defined", q.id)
        elif beliefs[belief_id].concept != q.concept:
            yield Issue("belief_concept_mismatch", f"belief {belief_id!r} belongs to another concept", q.id)


def interactive_blocks_valid(bundles, schemas: dict[str, dict]):
    """Widget exists, params fit its schema (fixed ranges), no markup or script in any string, belief starts valid."""
    for b in bundles:
        beliefs = {x.id: x for x in b.keys.beliefs}
        for blk in (x for x in b.lessons.blocks if x.kind == "interactive"):
            schema = CONCEPT_MAP_PARAMS if blk.widget == CONCEPT_MAP else schemas.get(blk.widget)
            if schema is None:
                yield Issue("unknown_widget", f"widget {blk.widget!r} has no params schema file", blk.id)
            else:
                for problem in check_params(schema, blk.params):
                    yield Issue("bad_params", problem, blk.id)
            texts = (blk.params, blk.caption, blk.description, blk.fallback.model_dump(), blk.belief_starts)
            for bad in unsafe_strings(texts):
                yield Issue("unsafe_text", f"markup or script-like text is not allowed: {bad[:40]!r}", blk.id)
            for belief_id, start in blk.belief_starts.items():
                if belief_id not in beliefs:
                    yield Issue("unknown_belief", f"belief {belief_id!r} is not defined", blk.id)
                elif beliefs[belief_id].concept != blk.concept:
                    yield Issue("belief_concept_mismatch", f"belief {belief_id!r} belongs to another concept", blk.id)
                elif schema is not None:
                    for problem in check_params(schema, {**blk.params, **start}):
                        yield Issue("bad_start", f"start for {belief_id!r}: {problem}", blk.id)


RULES: tuple[Rule, ...] = (
    paths_match_ids, duplicate_ids, sources_present, questions_complete, option_counts, scenarios_not_reused,
    graph_is_sound, references_exist, approvals_named, keys_match_questions,
)


def validate_bundles(bundles: list[ChapterBundle], widget_dir: Path | None = None) -> list[Issue]:
    schemas, issues = load_widget_schemas(widget_dir or WIDGET_SCHEMA_DIR)
    issues += (issue for rule in RULES for issue in rule(bundles))
    return issues + list(interactive_blocks_valid(bundles, schemas))


def validate_tree(root: Path, widget_dir: Path | None = None) -> list[Issue]:
    bundles, issues = load_tree(root)
    return issues + validate_bundles(bundles, widget_dir)


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 1:
        print("usage: python -m content_topic.validate <content folder>")
        return 2
    root = resolve_root(args[0])
    if not root.is_dir():
        print(f"not a folder: {root}")
        return 2
    issues = validate_tree(root)
    for issue in issues:
        print(issue)
    print(f"{len(issues)} problems" if issues else "0 problems")
    return 1 if issues else 0


if __name__ == "__main__":
    raise SystemExit(main())
