"""Real-stack harness for the visuals tests: a throwaway migrated Postgres database, a small chapter with interactive
blocks (and a concept map block) imported by the REAL importer, which checks them against the REAL widget schemas in
content/schema/widgets, then the real FastAPI app served with uvicorn.

Run from apps/api:  uv run --frozen python ../../tests/e2e/visuals/harness/serve_visuals_api.py

The content is TEST DATA written for these tests (marked approved by a fixture reviewer, as the other harness does).
It is not product content, and no product code path approves anything.
"""

import json
import os
import sys
import tempfile
import uuid
from pathlib import Path

sys.path.insert(0, os.getcwd())
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "harness"))

import uvicorn  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402

from db import config as dbconfig  # noqa: E402
from serve_api import migrate  # noqa: E402
from tests.unit.content_topic.builders import chapter_files, edit_json, write_chapter  # noqa: E402
from tests.unit.visuals.builders import interactive_block  # noqa: E402

PORT = int(os.environ.get("E2E_API_PORT", "8124"))
STATE = Path(__file__).resolve().parents[1] / ".state" / "db.json"
REVIEWER = "E2E Fixture Reviewer"


def build_content(root: Path) -> None:
    files = chapter_files("maths", "vis-diff", {"v.slope": [], "v.chain": ["v.slope"]}, "approved", REVIEWER)
    blocks = files["lessons"]["blocks"]
    blocks.append(interactive_block("v.slope", 1, "approved", REVIEWER))  # the tangent explorer, params x2, x 1, h 0.5
    blocks.append(
        interactive_block(
            "v.chain", 1, "approved", REVIEWER,
            widget="maths.chain-rule-viewer", params={"outer": "sin", "inner": "x2", "x": 1.0},
            caption="Outer derivative times inner derivative.",
            description="Step through the derivative of sin of x squared.",
            fallback={"steps": ["Inner: x squared.", "Outer: sine.", "Multiply the two derivatives."]},
        )
    )
    blocks.append(
        interactive_block(
            "v.chain", 2, "approved", REVIEWER,
            widget="core.concept-map", params={"chapter": "vis-diff"},
            caption="How the concepts of this chapter depend on each other.",
            description="A map of the two concepts in this chapter and the order to learn them.",
            fallback={"steps": ["Slope of a line comes first.", "The chain rule needs it."]},
        )
    )
    write_chapter(root, "maths", "vis-diff", files)
    names = {"v.slope": "Slope of a line", "v.chain": "The chain rule"}

    def fix_chapter(data):
        data["title"] = "Visual differentiation"
        for c in data["concepts"]:
            c["name"] = names[c["id"]]

    edit_json(root / "maths" / "vis-diff", "chapter", fix_chapter)


def main() -> None:
    admin = create_engine(dbconfig.test_owner_url(), isolation_level="AUTOCOMMIT")
    name = f"studytwin_e2e_{uuid.uuid4().hex[:10]}"
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    STATE.parent.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps({"database": name, "admin_url": dbconfig.test_owner_url()}))

    owner = create_engine(make_url(dbconfig.test_owner_url()).set(database=name))
    migrate(owner)
    root = Path(tempfile.mkdtemp(prefix="e2e-visuals-content-"))
    build_content(root)
    from content_topic.importer import import_tree

    report = import_tree(owner, root)
    print("content:", report.summary(), flush=True)
    if not report.ok if hasattr(report, "ok") else False:
        sys.exit("the visuals content did not import")

    os.environ["SUPABASE_JWT_SECRET"] = os.environ.get("E2E_JWT_SECRET", "e2e-secret-which-is-long-enough-for-hs256")
    os.environ["APP_DATABASE_URL"] = dbconfig.app_url(owner.url).render_as_string(hide_password=False)
    for key in [k for k in os.environ if k.startswith("GEMINI_")]:
        del os.environ[key]
    from fastapi import Depends

    from app import app
    from identity_consent.deps import require_consent
    from visuals.router import router as visuals_router

    # Until the coordinator mounts the visuals router in apps/api/app.py, mount it here exactly the way app.py mounts the others (behind consent).
    if not any(getattr(r, "path", "").startswith("/api/v1/visuals") for r in app.routes):
        app.include_router(visuals_router, dependencies=[Depends(require_consent)])

    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
