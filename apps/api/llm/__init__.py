"""AI layer: provider independent client, cache, limits, call log, privacy guard."""

from llm.config import EMBED_DIM, LLMSettings, ModelTier, RetryPolicy
from llm.errors import (
    LimitReached,
    LLMApiError,
    LLMBadResponse,
    LLMError,
    LLMTimeout,
    ModelNotFound,
    PrivacyViolation,
    RateLimited,
)

__all__ = [
    "EMBED_DIM",
    "LLMSettings",
    "ModelTier",
    "RetryPolicy",
    "LimitReached",
    "LLMApiError",
    "LLMBadResponse",
    "LLMError",
    "LLMTimeout",
    "ModelNotFound",
    "PrivacyViolation",
    "RateLimited",
]
