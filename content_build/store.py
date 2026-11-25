"""Disk storage: response cache (git-ignored), checkpoints and the build log (committed).

Files are written to a temp name and renamed, so a stop in the middle never leaves a half file.
Nothing stored here holds the API key: the cache keeps the reply text and model name only.
"""

from __future__ import annotations

import hashlib
import json
import os
from datetime import UTC, datetime
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel, ValidationError

M = TypeVar("M", bound=BaseModel)


def _write_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def request_key(tier: str, model: str, system: str | None, prompt: str, schema_name: str) -> str:
    """Hash of everything that decides a reply. The same request gets the same cached reply."""
    payload = json.dumps([tier, model, system or "", prompt, schema_name], ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class ResponseCache:
    def __init__(self, directory: Path) -> None:
        self._dir = Path(directory)

    def get(self, key: str) -> dict | None:
        path = self._dir / f"{key}.json"
        try:
            value = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None
        return value if isinstance(value, dict) else None

    def put(self, key: str, value: dict) -> None:
        _write_atomic(self._dir / f"{key}.json", json.dumps(value, ensure_ascii=False))


class JsonStore:
    """One JSON file per name, holding one Pydantic model (the checkpoints)."""

    def __init__(self, directory: Path) -> None:
        self._dir = Path(directory)

    def save(self, name: str, model: BaseModel) -> None:
        _write_atomic(self._dir / f"{name}.json", model.model_dump_json(indent=2) + "\n")

    def load(self, name: str, cls: type[M]) -> M | None:
        try:
            return cls.model_validate_json((self._dir / f"{name}.json").read_text(encoding="utf-8"))
        except (OSError, ValidationError):
            return None

    def names(self) -> list[str]:
        return sorted(p.stem for p in self._dir.glob("*.json")) if self._dir.is_dir() else []


class BuildLog:
    """Every decision, one JSON line each."""

    def __init__(self, path: Path) -> None:
        self._path = Path(path)

    def append(self, event: dict) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        line = json.dumps({"at": datetime.now(UTC).isoformat(timespec="seconds"), **event}, ensure_ascii=False)
        with self._path.open("a", encoding="utf-8") as handle:
            handle.write(line + "\n")
