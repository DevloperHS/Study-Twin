"""Runner: puts the repository root on sys.path so `content_build` imports without touching apps/api/pyproject.toml.

    uv run --directory apps/api python ../../content_build/run.py <plan|build|write>
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
for entry in (ROOT, ROOT / "apps" / "api"):  # the pipeline imports llm and content_topic from the api project
    if str(entry) not in sys.path:
        sys.path.insert(0, str(entry))

from content_build.cli import main  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(main())
