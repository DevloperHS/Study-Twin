"""Provider independent interface for the AI layer."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Generic, Protocol, TypeVar

from pydantic import BaseModel

from llm.config import ModelTier

T = TypeVar("T", bound=BaseModel)


@dataclass(frozen=True)
class Usage:
    model: str
    model_version: str | None = None
    input_tokens: int = 0
    output_tokens: int = 0


@dataclass(frozen=True)
class TextResult:
    text: str
    usage: Usage


@dataclass(frozen=True)
class JsonResult(Generic[T]):
    data: T
    usage: Usage


@dataclass(frozen=True)
class EmbedResult:
    vectors: list[list[float]]
    usage: Usage


class LLMClient(Protocol):
    """What the rest of the app calls. Callers pass an anonymous id, never a name or email.

    Every method raises a subclass of `llm.errors.LLMError` on failure.
    """

    async def generate_text(
        self,
        prompt: str,
        *,
        purpose: str,
        anon_id: str,
        tier: ModelTier = ModelTier.MAIN,
        system: str | None = None,
    ) -> TextResult: ...

    async def generate_json(
        self,
        prompt: str,
        schema: type[T],
        *,
        purpose: str,
        anon_id: str,
        tier: ModelTier = ModelTier.MAIN,
        system: str | None = None,
    ) -> JsonResult[T]: ...

    async def embed(
        self,
        texts: Sequence[str],
        *,
        purpose: str,
        anon_id: str | None = None,
        task_type: str | None = None,
    ) -> EmbedResult: ...
