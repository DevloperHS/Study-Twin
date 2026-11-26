"""Drops the throwaway database that serve_visuals_api.py created (named in ../.state/db.json). Run from apps/api."""

import json
import sys
from pathlib import Path

from sqlalchemy import create_engine, text

STATE = Path(__file__).resolve().parents[1] / ".state" / "db.json"

if STATE.exists():
    info = json.loads(STATE.read_text())
    name = info["database"]
    if not name.startswith("studytwin_e2e_"):
        sys.exit("refusing to drop a database this harness did not create")
    engine = create_engine(info["admin_url"], isolation_level="AUTOCOMMIT")
    with engine.connect() as conn:
        conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
    STATE.unlink()
    print("dropped", name)
