"""AI layer: provider independent client, cache, limits, call log, privacy guard."""

from llm.cache import (
    CachedExplanation,
    CacheKey,
    ExplanationCache,
    InMemoryExplanationCache,
)
from llm.calls import AICallRecord, AICallSink, InMemoryAICallSink
from llm.client import EmbedResult, JsonResult, LLMClient, TextResult, Usage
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
from llm.gemini import GeminiClient
from llm.limits import CounterStore, InMemoryCounterStore, LimitGate, Limits
from llm.privacy import (
    contains_personal_data,
    ensure_no_personal_data,
    validate_anon_id,
)

__all__ = [
    "EMBED_DIM",
    "AICallRecord",
    "AICallSink",
    "CacheKey",
    "CachedExplanation",
    "CounterStore",
    "EmbedResult",
    "ExplanationCache",
    "GeminiClient",
    "InMemoryAICallSink",
    "InMemoryCounterStore",
    "InMemoryExplanationCache",
    "JsonResult",
    "LLMApiError",
    "LLMBadResponse",
    "LLMClient",
    "LLMError",
    "LLMSettings",
    "LLMTimeout",
    "LimitGate",
    "LimitReached",
    "Limits",
    "ModelNotFound",
    "ModelTier",
    "PrivacyViolation",
    "RateLimited",
    "RetryPolicy",
    "TextResult",
    "Usage",
    "contains_personal_data",
    "ensure_no_personal_data",
    "validate_anon_id",
]
