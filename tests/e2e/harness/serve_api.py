"""E2E harness: a throwaway migrated Postgres database, test content imported with the owner engine,
and the real FastAPI app served with uvicorn.

Run from apps/api:  uv run --frozen python ../../tests/e2e/harness/serve_api.py

The content here is TEST DATA written for the web tests (the same way apps/api/tests/integration/content_topic
marks fixture content approved). It is not product content, and no product code path approves anything.
"""

import json
import os
import sys
import tempfile
import uuid
from pathlib import Path

sys.path.insert(0, os.getcwd())

import uvicorn  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402

from db import config as dbconfig  # noqa: E402

API_DIR = Path.cwd()
STATE = Path(__file__).resolve().parents[1] / ".state" / "db.json"
PORT = int(os.environ.get("E2E_API_PORT", "8123"))
REVIEWER = "E2E Fixture Reviewer"


def migrate(engine) -> None:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "db" / "migrations"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


def build_content(root: Path) -> None:
    from tests.unit.content_topic.builders import chapter_files, edit_json, write_chapter

    diff = chapter_files("maths", "e2e-diff", {"e2e.slope": [], "e2e.chain": ["e2e.slope"]}, "approved", REVIEWER)
    write_chapter(root, "maths", "e2e-diff", diff)
    apps = chapter_files("maths", "e2e-apps", {"e2e.maxima": ["e2e.chain"], "e2e.area": ["e2e.chain"], "e2e.rates": ["e2e.chain"]}, "approved", REVIEWER)
    write_chapter(root, "maths", "e2e-apps", apps)
    # One concept whose first question also needs a number (12.5 m/s, 1% tolerance): the numeric flag.
    speed = chapter_files("maths", "e2e-speed", {"e2e.speed": []}, "approved", REVIEWER)
    write_chapter(root, "maths", "e2e-speed", speed)

    names = {"e2e.slope": "Slope of a line", "e2e.chain": "The chain rule", "e2e.maxima": "Finding maxima", "e2e.area": "Area under a curve", "e2e.rates": "Related rates", "e2e.speed": "Speed of a car"}
    bodies = {
        "e2e.slope": "The slope tells how steep a line is.\nIt is rise over run.",
        "e2e.chain": (
            "The derivative measures how fast a quantity changes. For $f(x)=x^2$ the derivative is $f'(x)=2x$.\n"
            "A small change in x gives a small change in the output."
        ),
        "e2e.maxima": "A maximum is where the slope changes from positive to negative.",
        "e2e.area": "The area under a curve adds up many thin strips.",
        "e2e.rates": "Related rates link how two changing quantities move together.",
        "e2e.speed": "Speed is distance divided by time.",
    }

    def fix_chapter(data):
        data["title"] = {"e2e-diff": "Differentiation basics", "e2e-apps": "Using derivatives", "e2e-speed": "Motion basics"}[data["id"]]
        data["overview"] = {
            "covers": "How a function changes and how to measure it.",
            "why_it_matters": "Every rate of change in physics starts here.",
            "leads_to": "Finding the biggest and smallest values.",
        }
        for c in data["concepts"]:
            c["name"] = names[c["id"]]

    def fix_lessons(data):
        for b in data["blocks"]:
            if b["id"].endswith(".b1"):
                b["body"] = bodies[b["concept"]]
            if b["id"].endswith(".b2"):
                b["body"] = r"\frac{d}{dx}\left(x^2\right)=2x"
            if b["id"].endswith(".b3"):
                b["body"] = "The tangent line touches the curve at one point"

    def numeric_key(data):
        for k in data["keys"]:
            if k["question"] == "e2e.speed.qa":
                k["numeric_key"] = {"value": 12.5, "unit": "m/s", "tolerance": 0.01}

    edit_json(root / "maths" / "e2e-speed", "answer_keys", numeric_key)
    for chapter in ("e2e-diff", "e2e-apps", "e2e-speed"):
        d = root / "maths" / chapter
        edit_json(d, "chapter", fix_chapter)
        edit_json(d, "lessons", fix_lessons)


def real_ai_env() -> None:
    """The real model is used only when E2E_REAL_AI=1 (the key comes from the environment or the repo-root .env, never printed).
    Otherwise the key is removed, so explanations take the real no-key fallback path and no quota is spent."""
    for name in [n for n in os.environ if n.startswith("GEMINI_")]:
        if os.environ.get("E2E_REAL_AI") != "1":
            del os.environ[name]
    if os.environ.get("E2E_REAL_AI") != "1" or os.environ.get("GEMINI_API_KEY"):
        return
    for parent in Path(__file__).resolve().parents:
        dotenv = parent / ".env"
        if dotenv.is_file():
            for line in dotenv.read_text(encoding="utf-8").splitlines():
                name, sep, value = line.partition("=")
                if sep and name.strip().startswith("GEMINI_"):
                    os.environ.setdefault(name.strip(), value.strip().strip('"').strip("'"))
            break


def main() -> None:
    real_ai_env()
    admin = create_engine(dbconfig.test_owner_url(), isolation_level="AUTOCOMMIT")
    name = f"studytwin_e2e_{uuid.uuid4().hex[:10]}"
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    STATE.parent.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps({"database": name, "admin_url": dbconfig.test_owner_url()}))

    owner = create_engine(make_url(dbconfig.test_owner_url()).set(database=name))
    migrate(owner)
    root = Path(tempfile.mkdtemp(prefix="e2e-content-"))
    build_content(root)
    from content_topic.importer import import_tree

    report = import_tree(owner, root)
    print("content:", report.summary(), flush=True)

    os.environ["SUPABASE_JWT_SECRET"] = os.environ.get("E2E_JWT_SECRET", "e2e-secret-which-is-long-enough-for-hs256")
    os.environ["APP_DATABASE_URL"] = dbconfig.app_url(owner.url).render_as_string(hide_password=False)
    from app import app

    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
