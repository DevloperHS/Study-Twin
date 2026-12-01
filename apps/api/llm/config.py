"""Settings for the AI layer. The embedding size lives here and nowhere else."""

from __future__ import annotations

import enum
from collections.abc import Mapping
from dataclasses import dataclass, field

# One constant for the whole app. The saved_notes migration uses it for the vector column.
EMBED_DIM = 768

DEFAULT_MODEL_MAIN = "gemini-3.8-flash"
DEFAULT_MODEL_SMALL = "gemini-3.5-flash-lite"
DEFAULT_MODEL_CHECK = "gemini-4-hydrogen"
DEFAULT_MODEL_CHECK_FALLBACK = "gemini-3.6-flash"
DEFAULT_MODEL_EMBED = "gemini-embedding-2"


class ModelTier(enum.StrEnum):
    MAIN = "main"  # explanations, feedback, content drafts
    SMALL = "small"  # small jobs, classifying
    CHECK = "check"  # blind check of content


@dataclass(frozen=True)
class RetryPolicy:
    """Slow exponential backoff for HTTP 429 and 503."""

    attempts: int = 4  # total tries, including the first
    base_delay: float = 5.0  # seconds before the first retry
    factor: float = 2.0
    max_delay: float = 60.0

    def delay(self, retry_number: int) -> float:
        """Delay before retry number `retry_number` (1 for the first retry)."""
        return min(self.base_delay * self.factor ** (retry_number - 1), self.max_delay)


@dataclass(frozen=True)
class LLMSettings:
    api_key: str = field(repr=False, default="")
    model_main: str = DEFAULT_MODEL_MAIN
    model_small: str = DEFAULT_MODEL_SMALL
    model_check: str = DEFAULT_MODEL_CHECK
    model_check_fallback: str = DEFAULT_MODEL_CHECK_FALLBACK
    model_embed: str = DEFAULT_MODEL_EMBED
    embed_dim: int = EMBED_DIM
    timeout_seconds: float = 60.0
    retry: RetryPolicy = RetryPolicy()
    base_url: str | None = None  # tests point this at a local server

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> LLMSettings:
        def get(name: str, default: str) -> str:
            return env.get(name) or default

        def seconds(name: str, default: float) -> float:
            try:
                value = float(env.get(name, ""))
            except ValueError:
                return default
            return value if value > 0 else default

        return cls(
            timeout_seconds=seconds("GEMINI_TIMEOUT_SECONDS", cls.timeout_seconds),
            api_key=env.get("GEMINI_API_KEY", ""),
            model_main=get("GEMINI_MODEL_MAIN", DEFAULT_MODEL_MAIN),
            model_small=get("GEMINI_MODEL_SMALL", DEFAULT_MODEL_SMALL),
            model_check=get("GEMINI_MODEL_CHECK", DEFAULT_MODEL_CHECK),
            model_embed=get("GEMINI_MODEL_EMBED", DEFAULT_MODEL_EMBED),
        )

    def model_for(self, tier: ModelTier) -> str:
        return {
            ModelTier.MAIN: self.model_main,
            ModelTier.SMALL: self.model_small,
            ModelTier.CHECK: self.model_check,
        }[tier]

    def fallback_for(self, tier: ModelTier) -> str | None:
        # explanations and the content check fall back to 3.6 when their model is gone or overloaded
        return self.model_check_fallback if tier in (ModelTier.MAIN, ModelTier.CHECK) else None
