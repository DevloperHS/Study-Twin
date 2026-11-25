"""Read the repo-root `.env` into a dict. The values are never printed, logged or written anywhere."""

from __future__ import annotations

from pathlib import Path


def parse_env(text: str) -> dict[str, str]:
    values: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export "):]
        name, sep, value = line.partition("=")
        name = name.strip()
        if not sep or not name or " " in name:
            continue
        values[name] = value.strip().strip("\"'")
    return values


def find_env_file(start: Path) -> Path | None:
    """First `.env` in `start` or any parent folder."""
    start = Path(start).resolve()
    for folder in (start, *start.parents):
        candidate = folder / ".env"
        if candidate.is_file():
            return candidate
    return None


def load_env(start: Path) -> dict[str, str]:
    path = find_env_file(start)
    return parse_env(path.read_text(encoding="utf-8")) if path else {}
