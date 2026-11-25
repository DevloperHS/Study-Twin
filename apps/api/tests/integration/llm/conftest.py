import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))  # for fake_gemini_server

from fake_gemini_server import TEST_KEY, FakeGemini  # noqa: E402

from llm.calls import InMemoryAICallSink  # noqa: E402
from llm.config import LLMSettings, RetryPolicy  # noqa: E402
from llm.gemini import GeminiClient  # noqa: E402


@pytest.fixture
def server():
    s = FakeGemini().start()
    yield s
    s.stop()


@pytest.fixture
def sink():
    return InMemoryAICallSink()


@pytest.fixture
def sleeps():
    return []


@pytest.fixture
def make_client(server, sink, sleeps):
    def _make(**overrides):
        async def fake_sleep(seconds: float) -> None:
            sleeps.append(seconds)  # record the real backoff schedule without waiting

        settings = LLMSettings(
            api_key=TEST_KEY,
            base_url=server.base_url,
            retry=overrides.pop("retry", RetryPolicy(attempts=4, base_delay=5, factor=2, max_delay=60)),
            **overrides,
        )
        return GeminiClient(settings, sink=sink, sleep=fake_sleep)

    return _make
