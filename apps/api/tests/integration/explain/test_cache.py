from sqlalchemy import text

from explain import DbExplanationCache
from explain.cache import MAX_ENTRIES, ExplainCacheKey


def key(content, sel="word:4:9", level="standard", variant="default", version=1):
    return ExplainCacheKey(content.concept_id, content.text_block, version, level, variant, sel)


def test_miss_then_hit(app_engine, content):
    cache = DbExplanationCache(app_engine)
    k = key(content)
    assert cache.get(k) is None
    cache.put(k, "outer, then inner", "model-x")
    hit = cache.get(k)
    assert hit is not None and hit.text == "outer, then inner" and hit.model == "model-x"


def test_each_part_of_the_key_separates_entries(app_engine, content):
    cache = DbExplanationCache(app_engine)
    base = key(content, sel="word:0:3")
    cache.put(base, "base", "m")
    for other in (
        key(content, sel="word:0:4"),
        key(content, sel="word:0:3", level="basic"),
        key(content, sel="word:0:3", variant="steps"),
        key(content, sel="word:0:3", version=2),
    ):
        assert cache.get(other) is None
    assert cache.get(base).text == "base"


def test_same_row_holds_several_selections(app_engine, content):
    cache = DbExplanationCache(app_engine)
    cache.put(key(content, sel="line:0:10", level="advanced"), "one", "m")
    cache.put(key(content, sel="line:0:20", level="advanced"), "two", "m")
    assert cache.get(key(content, sel="line:0:10", level="advanced")).text == "one"
    assert cache.get(key(content, sel="line:0:20", level="advanced")).text == "two"


def test_oldest_selection_is_dropped_past_the_limit(app_engine, content):
    cache = DbExplanationCache(app_engine)
    for i in range(MAX_ENTRIES + 3):
        cache.put(key(content, sel=f"word:{i}:{i + 1}", level="basic", variant="example"), f"t{i}", "m")
    assert cache.get(key(content, sel="word:0:1", level="basic", variant="example")) is None
    last = MAX_ENTRIES + 2
    assert cache.get(key(content, sel=f"word:{last}:{last + 1}", level="basic", variant="example")).text == f"t{last}"


def test_hits_are_counted_and_the_row_is_generic(app_engine, owner_engine, content):
    cache = DbExplanationCache(app_engine)
    k = key(content, sel="word:9:12", level="basic", variant="simpler")
    cache.put(k, "generic", "m")
    cache.get(k)
    cache.get(k)
    with owner_engine.connect() as c:
        row = c.execute(
            text("SELECT hits, body, concept_id FROM explanation_cache WHERE block_id=:b AND level='basic' "
                 "AND variant='simpler'"), {"b": content.text_block}).one()
    assert row.hits == 2 and row.concept_id == content.concept_id
    assert "student" not in row.body.lower() and "anon" not in row.body.lower()
