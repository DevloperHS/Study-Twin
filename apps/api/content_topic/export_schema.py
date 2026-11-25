"""Writes the JSON Schema of each content file to content/schema/. `uv run python -m content_topic.export_schema`."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from content_topic.loader import REPO_ROOT
from content_topic.models import FILES

SCHEMA_DIR = REPO_ROOT / "content" / "schema"


def build_schemas() -> dict[str, dict]:
    return {name: model.model_json_schema() for name, model in FILES.items()}


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    out = Path(args[0]) if args else SCHEMA_DIR
    out.mkdir(parents=True, exist_ok=True)
    for name, schema in build_schemas().items():
        (out / f"{name}.schema.json").write_text(json.dumps(schema, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
