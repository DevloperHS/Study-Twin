"""Builds small, real content files for tests. Not product content: every text is a placeholder."""

import json
from pathlib import Path

OPTION_IDS = "abcde"


def concept_files(cid: str, prerequisites: list[str], status: str = "draft", approved_by: str | None = None):
    """(concept dict, blocks, questions, beliefs, keys) for one valid concept."""
    concept = {
        "id": cid, "name": f"Concept {cid}", "difficulty": 2,
        "sources": [{"title": f"Source book for {cid}"}], "prerequisites": prerequisites,
        "status": status, "approved_by": approved_by,
    }
    blocks = [
        {"id": f"{cid}.b1", "concept": cid, "kind": "text", "body": f"Idea of {cid}: $x^2$ grows.",
         "formula_terms": ["x^2"], "concept_tags": [cid], "status": status, "approved_by": approved_by},
        {"id": f"{cid}.b2", "concept": cid, "kind": "formula", "body": "y = x^2", "formula_terms": ["y", "x"],
         "status": status, "approved_by": approved_by},
        {"id": f"{cid}.b3", "concept": cid, "kind": "diagram", "body": f"Picture for {cid}",
         "diagram_ref": f"diagrams/{cid}.svg", "status": status, "approved_by": approved_by},
    ]
    questions, keys, beliefs = [], [], []
    for purpose, count, correct in (("A", 4, ["a"]), ("B", 5, ["a", "b"]), ("C", 5, ["a", "c"])):
        qid = f"{cid}.q{purpose.lower()}"
        ids = OPTION_IDS[:count]
        questions.append({
            "id": qid, "concept": cid, "purpose": purpose,
            "scenario": f"Scenario of purpose {purpose} about {cid} in its own real setting.",
            "prompt": f"Question {purpose} for {cid}?",
            "options": [{"id": i, "text": f"Option {i} of {qid}"} for i in ids],
            "status": status, "approved_by": approved_by,
        })
        wrong = [i for i in ids if i not in correct]
        for i in wrong:
            beliefs.append({"id": f"{qid}.bel-{i}", "concept": cid, "name": f"Wrong belief {i} of {qid}"})
        keys.append({"question": qid, "correct": correct,
                     "option_beliefs": {i: f"{qid}.bel-{i}" for i in wrong}, "explanation": f"Because {qid}."})
    return concept, blocks, questions, beliefs, keys


def chapter_files(subject: str, chapter: str, graph: dict[str, list[str]], status: str = "draft",
                  approved_by: str | None = None) -> dict[str, dict]:
    """Four file dicts for a chapter whose concepts and prerequisites are `graph` (concept -> prerequisites)."""
    parts = [concept_files(c, list(p), status, approved_by) for c, p in graph.items()]
    return {
        "chapter": {
            "format_version": 1, "id": chapter, "subject": subject, "title": f"Chapter {chapter}",
            "overview": {"covers": "What it covers.", "why_it_matters": "Why it matters.", "leads_to": "Where it leads."},
            "status": status, "approved_by": approved_by, "concepts": [p[0] for p in parts],
        },
        "lessons": {"format_version": 1, "chapter": chapter, "blocks": [b for p in parts for b in p[1]]},
        "questions": {"format_version": 1, "chapter": chapter, "questions": [q for p in parts for q in p[2]]},
        "answer_keys": {"format_version": 1, "chapter": chapter,
                        "beliefs": [b for p in parts for b in p[3]], "keys": [k for p in parts for k in p[4]]},
    }


def write_chapter(root: Path, subject: str, chapter: str, files: dict[str, dict]) -> Path:
    directory = root / subject / chapter
    directory.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (directory / f"{name}.json").write_text(json.dumps(data, indent=2), encoding="utf-8")
    return directory


def edit_json(directory: Path, name: str, change) -> None:
    """Load `<name>.json`, let `change(data)` modify it, write it back."""
    path = directory / f"{name}.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    change(data)
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")
