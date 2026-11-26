"""Widget parameter schemas and the "no code in content" check (docs/specs/visuals.md).

A widget is code written and reviewed by people. A lesson block only names it and gives parameters. The
parameters are checked here against `content/schema/widgets/<widget-id>.params.schema.json`, a JSON Schema
written by the widget's author. Only a small, strict subset of JSON Schema is understood: a keyword outside it
is reported, never ignored, so a schema can not silently stop checking something.

Pure functions; no database.
"""

from __future__ import annotations

import json
import math
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from content_topic.loader import REPO_ROOT, Issue

WIDGET_SCHEMA_DIR = REPO_ROOT / "content" / "schema" / "widgets"
SCHEMA_SUFFIX = ".params.schema.json"
CONCEPT_MAP = "core.concept-map"  # built in: no schema file, params are fixed below
CONCEPT_MAP_PARAMS: dict[str, Any] = {
    "type": "object",
    "properties": {"subject": {"type": "string", "pattern": r"^[a-z0-9][a-z0-9._-]*$", "maxLength": 120},
                   "chapter": {"type": "string", "pattern": r"^[a-z0-9][a-z0-9._-]*$", "maxLength": 120}},
}

_ANNOTATIONS = {"$schema", "$id", "$comment", "title", "description", "default", "examples", "start_cases"}
_KEYWORDS = {"type", "properties", "required", "additionalProperties", "enum", "const", "minimum", "maximum",
             "exclusiveMinimum", "exclusiveMaximum", "minItems", "maxItems", "items", "minLength", "maxLength",
             "pattern", "anyOf"}
_TYPES = {"object", "array", "string", "number", "integer", "boolean", "null"}

# Anything that looks like markup or script is refused in every string a block carries.
_UNSAFE = re.compile(
    r"<|`|=>|\$\{"
    r"|j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:"
    r"|\bon[a-z]+\s*="
    r"|\b(?:eval|import|require)\s*\(|\bnew\s+function\b|\bfunction\s*\("
    r"|\bdata\s*:\s*[a-z]+/"
    r"|\b(?:window|document|globalthis)\s*\."
    r"|&lt|&gt|&#|%3c|%3e",
    re.IGNORECASE,
)


class SchemaError(ValueError):
    """The schema uses something this checker does not understand."""


def is_unsafe_text(text: str) -> bool:
    return bool(_UNSAFE.search(text))


def unsafe_strings(value: Any) -> list[str]:
    """Every string (keys and values, at any depth) that looks like markup or script."""
    if isinstance(value, str):
        return [value] if is_unsafe_text(value) else []
    if isinstance(value, Mapping):
        return [s for k, v in value.items() for s in (*unsafe_strings(k), *unsafe_strings(v))]
    if isinstance(value, (list, tuple)):
        return [s for v in value for s in unsafe_strings(v)]
    return []


# --- schema subset ----------------------------------------------------------------------------


def check_schema(schema: Any, path: str = "schema") -> None:
    """Raise SchemaError unless the schema only uses the supported subset."""
    if not isinstance(schema, dict):
        raise SchemaError(f"{path} must be an object")
    for key in schema:
        if key not in _KEYWORDS and key not in _ANNOTATIONS and not key.startswith("x-"):
            raise SchemaError(f"{path}: keyword {key!r} is not supported")
    kind = schema.get("type")
    if kind is not None and kind not in _TYPES:
        raise SchemaError(f"{path}: unknown type {kind!r}")
    for name, sub in (schema.get("properties") or {}).items():
        check_schema(sub, f"{path}.properties.{name}")
    if "items" in schema:
        check_schema(schema["items"], f"{path}.items")
    for i, sub in enumerate(schema.get("anyOf") or []):
        check_schema(sub, f"{path}.anyOf[{i}]")
    if "pattern" in schema:
        re.compile(schema["pattern"])


def _is_number(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _type_ok(kind: str, v: Any) -> bool:
    return {
        "object": isinstance(v, dict), "array": isinstance(v, list), "string": isinstance(v, str),
        "number": _is_number(v), "integer": _is_number(v) and float(v).is_integer(),
        "boolean": isinstance(v, bool), "null": v is None,
    }[kind]


def _walk(schema: dict, v: Any, path: str, partial: bool, out: list[str]) -> None:
    kind = schema.get("type")
    if kind and not _type_ok(kind, v):
        out.append(f"{path}: must be of type {kind}")
        return
    if "enum" in schema and not any(v == e and type(v) is type(e) for e in schema["enum"]):
        out.append(f"{path}: must be one of {schema['enum']}")
    if "const" in schema and v != schema["const"]:
        out.append(f"{path}: must equal {schema['const']!r}")
    if _is_number(v):
        for key, bad in (("minimum", lambda b: v < b), ("maximum", lambda b: v > b),
                         ("exclusiveMinimum", lambda b: v <= b), ("exclusiveMaximum", lambda b: v >= b)):
            if key in schema and bad(schema[key]):
                out.append(f"{path}: {key} is {schema[key]}")
    if isinstance(v, str):
        if len(v) < schema.get("minLength", 0) or len(v) > schema.get("maxLength", math.inf):
            out.append(f"{path}: length outside {schema.get('minLength', 0)}..{schema.get('maxLength', 'any')}")
        if "pattern" in schema and not re.search(schema["pattern"], v):
            out.append(f"{path}: does not match the allowed pattern")
    if isinstance(v, list):
        if len(v) < schema.get("minItems", 0) or len(v) > schema.get("maxItems", math.inf):
            out.append(f"{path}: item count outside {schema.get('minItems', 0)}..{schema.get('maxItems', 'any')}")
        if "items" in schema:
            for i, item in enumerate(v):
                _walk(schema["items"], item, f"{path}[{i}]", partial, out)
    if isinstance(v, dict):
        props = schema.get("properties", {})
        if not partial:
            out.extend(f"{path}.{k}: is required" for k in schema.get("required", []) if k not in v)
        for k, item in v.items():
            if k in props:
                _walk(props[k], item, f"{path}.{k}", partial, out)
            elif schema.get("additionalProperties") is not True:
                out.append(f"{path}.{k}: is not a parameter of this widget")
    if "anyOf" in schema and not any(not _errors(s, v, path, partial) for s in schema["anyOf"]):
        out.append(f"{path}: matches none of the allowed shapes")


def _errors(schema: dict, v: Any, path: str, partial: bool) -> list[str]:
    out: list[str] = []
    _walk(schema, v, path, partial, out)
    return out


def check_params(schema: dict, params: Any, partial: bool = False) -> list[str]:
    """Problems with `params` under `schema` (empty list: fine). `partial` skips `required` (for overrides)."""
    return _errors(schema, params, "params", partial)


# --- loading ----------------------------------------------------------------------------------


def load_widget_schemas(directory: Path = WIDGET_SCHEMA_DIR) -> tuple[dict[str, dict], list[Issue]]:
    """Every `<widget-id>.params.schema.json` in the folder, keyed by widget id. A missing folder: no widgets."""
    schemas: dict[str, dict] = {}
    issues: list[Issue] = []
    if not directory.is_dir():
        return schemas, issues
    for path in sorted(directory.glob(f"*{SCHEMA_SUFFIX}")):
        widget = path.name[: -len(SCHEMA_SUFFIX)]
        try:
            schema = json.loads(path.read_text(encoding="utf-8"))
            check_schema(schema)
            if schema.get("type") != "object":
                raise SchemaError("the top level must be of type object")
            for belief, start in (schema.get("start_cases") or {}).items():
                problems = check_params(schema, start, partial=True)
                if problems:
                    raise SchemaError(f"start_cases[{belief!r}]: {'; '.join(problems)}")
        except (json.JSONDecodeError, SchemaError, re.error) as e:
            issues.append(Issue("widget_schema_invalid", str(e), str(path)))
            continue
        schemas[widget] = schema
    return schemas, issues


# --- what lesson_blocks.body holds for kind `interactive` -------------------------------------


class StoredFallback(BaseModel):
    steps: list[str]
    image_ref: str | None = None


class StoredInteractive(BaseModel):
    """The JSON the importer writes into `body`. `belief_starts` is for code only: it never reaches a student."""

    widget: str
    params: dict[str, Any]
    caption: str
    description: str
    fallback: StoredFallback
    belief_starts: dict[str, dict[str, Any]] = {}


def parse_interactive_body(body: str) -> StoredInteractive:
    return StoredInteractive.model_validate_json(body)
