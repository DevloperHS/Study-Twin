import pytest

from llm.cache import CacheKey, InMemoryExplanationCache


def key(**kw):
    base = dict(concept_id="c1", block_id="b1", level="beginner", style="plain")
    return CacheKey(**{**base, **kw})


async def test_miss_then_hit():
    cache = InMemoryExplanationCache()
    assert await cache.get(key()) is None
    stored = await cache.put(key(), "an explanation", "gemini-3.8-flash")
    got = await cache.get(key())
    assert got == stored
    assert got.text == "an explanation" and got.model == "gemini-3.8-flash"


@pytest.mark.parametrize("field", ["concept_id", "block_id", "level", "style"])
async def test_each_key_part_separates_entries(field):
    cache = InMemoryExplanationCache()
    await cache.put(key(), "base", "m")
    assert await cache.get(key(**{field: "other"})) is None


async def test_put_overwrites():
    cache = InMemoryExplanationCache()
    await cache.put(key(), "old", "m")
    await cache.put(key(), "new", "m")
    assert (await cache.get(key())).text == "new"
    assert len(cache) == 1


async def test_bounded_and_evicts_least_recently_used():
    cache = InMemoryExplanationCache(max_entries=2)
    await cache.put(key(block_id="a"), "A", "m")
    await cache.put(key(block_id="b"), "B", "m")
    await cache.get(key(block_id="a"))  # a is now the most recent
    await cache.put(key(block_id="c"), "C", "m")
    assert await cache.get(key(block_id="b")) is None
    assert (await cache.get(key(block_id="a"))).text == "A"
    assert (await cache.get(key(block_id="c"))).text == "C"
    assert len(cache) == 2


def test_rejects_zero_size():
    with pytest.raises(ValueError):
        InMemoryExplanationCache(max_entries=0)
