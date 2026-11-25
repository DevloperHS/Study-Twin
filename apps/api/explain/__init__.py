"""Select to explain: approved content in, a labelled AI explanation out, the written lesson as fallback."""

from explain.cache import DbExplanationCache, ExplainCacheKey
from explain.router import get_explain_service, router
from explain.service import ExplainService, build_service

__all__ = ["DbExplanationCache", "ExplainCacheKey", "ExplainService", "build_service", "get_explain_service", "router"]
