import json

from content_build.drafts import OverviewDraft
from content_build.store import BuildLog, JsonStore, ResponseCache, request_key


def test_request_key_depends_on_every_part_and_is_stable():
    base = request_key("main", "m1", "sys", "prompt", "Schema")
    assert base == request_key("main", "m1", "sys", "prompt", "Schema")
    for other in (("check", "m1", "sys", "prompt", "Schema"), ("main", "m2", "sys", "prompt", "Schema"),
                  ("main", "m1", "sys2", "prompt", "Schema"), ("main", "m1", "sys", "prompt2", "Schema"),
                  ("main", "m1", "sys", "prompt", "Other")):
        assert request_key(*other) != base
    assert len(base) == 64


def test_cache_miss_then_hit_survives_a_new_instance(tmp_path):
    cache = ResponseCache(tmp_path / "cache")
    key = request_key("main", "m", None, "p", "S")
    assert cache.get(key) is None
    cache.put(key, {"model": "gemini-x", "text": '{"a": 1}'})
    assert ResponseCache(tmp_path / "cache").get(key) == {"model": "gemini-x", "text": '{"a": 1}'}


def test_cache_ignores_a_corrupt_file_and_leaves_no_temp_files(tmp_path):
    cache = ResponseCache(tmp_path)
    key = request_key("main", "m", None, "p", "S")
    (tmp_path / f"{key}.json").write_text("{not json")
    assert cache.get(key) is None
    cache.put(key, {"model": "m", "text": "{}"})
    assert cache.get(key) == {"model": "m", "text": "{}"}
    assert [p.name for p in tmp_path.iterdir()] == [f"{key}.json"]


def test_json_store_round_trips_models_and_lists_names(tmp_path):
    store = JsonStore(tmp_path / "cp")
    assert store.load("overview-x", OverviewDraft) is None
    store.save("overview-x", OverviewDraft(covers="c", why_it_matters="w", leads_to="l"))
    assert store.load("overview-x", OverviewDraft).covers == "c"
    assert store.names() == ["overview-x"]


def test_json_store_names_are_safe_file_names(tmp_path):
    store = JsonStore(tmp_path)
    store.save("maths.diff.chain-rule", OverviewDraft(covers="c", why_it_matters="w", leads_to="l"))
    assert (tmp_path / "maths.diff.chain-rule.json").exists()


def test_build_log_appends_json_lines_with_a_timestamp(tmp_path):
    log = BuildLog(tmp_path / "log.jsonl")
    log.append({"event": "a", "n": 1})
    log.append({"event": "b"})
    lines = [json.loads(x) for x in (tmp_path / "log.jsonl").read_text().splitlines()]
    assert [x["event"] for x in lines] == ["a", "b"]
    assert all("at" in x for x in lines)
