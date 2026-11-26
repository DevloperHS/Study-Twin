from llm import EMBED_DIM, LLMSettings, ModelTier
from llm.config import RetryPolicy


def test_defaults_match_prd():
    s = LLMSettings.from_env({})
    assert s.model_for(ModelTier.MAIN) == "gemini-3.8-flash"
    assert s.model_for(ModelTier.SMALL) == "gemini-3.5-flash-lite"
    assert s.model_for(ModelTier.CHECK) == "gemini-4-hydrogen"
    assert s.fallback_for(ModelTier.CHECK) == "gemini-3.6-flash"
    assert s.fallback_for(ModelTier.MAIN) == "gemini-3.6-flash"
    assert s.fallback_for(ModelTier.SMALL) is None
    assert s.model_embed == "gemini-embedding-2"
    assert s.embed_dim == EMBED_DIM == 768


def test_env_overrides_and_blank_means_default():
    s = LLMSettings.from_env({"GEMINI_MODEL_MAIN": "m-x", "GEMINI_MODEL_SMALL": ""})
    assert s.model_main == "m-x"
    assert s.model_small == "gemini-3.5-flash-lite"


def test_key_never_in_repr():
    s = LLMSettings.from_env({"GEMINI_API_KEY": "secret-key-123"})
    assert s.api_key == "secret-key-123"
    assert "secret-key-123" not in repr(s)
    assert "secret-key-123" not in str(s)


def test_backoff_is_exponential_and_capped():
    p = RetryPolicy(base_delay=5, factor=2, max_delay=60)
    assert [p.delay(i) for i in (1, 2, 3, 4, 5)] == [5, 10, 20, 40, 60]


def test_timeout_can_be_set_from_the_environment():
    assert LLMSettings.from_env({"GEMINI_TIMEOUT_SECONDS": "240"}).timeout_seconds == 240.0
    assert LLMSettings.from_env({}).timeout_seconds == 60.0


def test_bad_timeout_values_fall_back_to_the_default():
    for bad in ("", "abc", "-5", "0"):
        assert LLMSettings.from_env({"GEMINI_TIMEOUT_SECONDS": bad}).timeout_seconds == 60.0
