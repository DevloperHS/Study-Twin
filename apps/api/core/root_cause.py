"""Root-cause walk over the prerequisite graph (PRD 2.6). At most 3 levels."""

from collections.abc import Mapping, Sequence

from core.schemas import RootCauseResult

MAX_DEPTH = 3


def find_root_cause(
    concept_id: str,
    prerequisites: Mapping[str, Sequence[str]],
    failed: Mapping[str, bool],
) -> RootCauseResult:
    """Walk down from a concept the student failed twice.

    prerequisites: concept -> its direct prerequisites (plain data; unknown nodes have none).
    failed: results of prerequisite tests so far (True = failed). Absent = not tested yet.

    Failed prerequisites are walked further; passed ones are not. Prerequisites that
    still need a test come back in `pending`: test them and call again.
    """
    parent: dict[str, str] = {}
    depth_of: dict[str, int] = {}
    visited = {concept_id}
    checked: list[str] = []
    pending: list[str] = []
    root: str | None = None

    frontier = [concept_id]
    for depth in range(1, MAX_DEPTH + 1):
        next_frontier: list[str] = []
        for node in frontier:
            for prereq in prerequisites.get(node, ()):
                if prereq in visited:
                    continue
                visited.add(prereq)
                parent[prereq], depth_of[prereq] = node, depth
                if prereq not in failed:
                    pending.append(prereq)
                    continue
                checked.append(prereq)
                if failed[prereq]:
                    if root is None or depth > depth_of[root]:
                        root = prereq  # strictly deeper only, so ties keep the first found
                    next_frontier.append(prereq)
        frontier = next_frontier

    chain: list[str] = []
    node = root
    while node is not None:  # parents lead back to concept_id, which has none
        chain.append(node)
        node = parent.get(node)

    return RootCauseResult(
        root=root,
        chain=tuple(reversed(chain)),
        checked=tuple(checked),
        pending=tuple(pending),
        depth=depth_of.get(root, 0) if root else 0,
    )
