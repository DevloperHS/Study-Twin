"""Small real content files with interactive blocks. Placeholder text only."""

import copy

from tests.unit.content_topic.builders import chapter_files

WIDGET = "maths.tangent-explorer"
PARAMS = {"function": "x2", "x": 1.0, "h": 0.5}


def interactive_block(concept: str, n: int = 1, status: str = "draft", approved_by: str | None = None, **over) -> dict:
    block = {
        "id": f"{concept}.i{n}", "concept": concept, "kind": "interactive", "widget": WIDGET,
        "params": dict(PARAMS), "caption": "Slide h towards zero and watch the secant become the tangent.",
        "description": "A curve with a straight line through two points. The second point moves closer as h shrinks.",
        "fallback": {"steps": ["Draw the curve.", "Join two points on it.", "Move the second point closer."]},
        "status": status, "approved_by": approved_by,
    }
    block.update(over)
    return block


def chapter_with_interactive(subject: str, chapter: str, graph: dict[str, list[str]], status: str = "draft",
                             approved_by: str | None = None, **over) -> dict[str, dict]:
    """chapter_files(...) plus one interactive block on the first concept."""
    files = chapter_files(subject, chapter, graph, status, approved_by)
    first = next(iter(graph))
    files["lessons"]["blocks"].append(interactive_block(first, 1, status, approved_by, **over))
    return files


def deep(d):
    return copy.deepcopy(d)
