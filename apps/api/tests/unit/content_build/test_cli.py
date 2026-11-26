import os

from content_build.chain_maths import MATHS_CHAIN
from content_build.cli import main, plan_text
from content_build.store import JsonStore

from tests.unit.content_build.builders import record


def test_plan_counts_calls_for_the_whole_chain_when_nothing_is_done(tmp_path):
    text = plan_text(MATHS_CHAIN, JsonStore(tmp_path))
    assert "12 concepts" in text and "12 to build" in text
    assert "main model: 26 calls" in text and "check model: 12 calls" in text


def test_plan_skips_finished_concepts_and_overviews(tmp_path):
    from tests.unit.content_build.builders import OVERVIEW

    store = JsonStore(tmp_path)
    store.save("overview-differentiation", OVERVIEW)
    for concept in MATHS_CHAIN[0].concepts:
        store.save(concept.id, record(concept.id, "differentiation"))
    text = plan_text(MATHS_CHAIN, store)
    assert "6 to build" in text and "main model: 13 calls" in text and "check model: 6 calls" in text


def test_parse_args_reads_the_command_and_an_optional_writer_model():
    from content_build.cli import parse_args

    assert parse_args(["plan"]) == ("plan", None)
    assert parse_args(["build", "--writer", "gemini-3.6-flash"]) == ("build", "gemini-3.6-flash")
    assert parse_args(["build", "--writer"]) is None
    assert parse_args(["plan", "extra"]) is None
    assert parse_args([]) is None


def test_unknown_command_is_a_usage_error(capsys):
    assert main(["nonsense"]) == 2
    assert "usage" in capsys.readouterr().out.lower()


def test_main_without_a_key_stops_before_any_call(tmp_path, monkeypatch, capsys):
    # A real folder with no .env and no GEMINI_* settings in the process: the run must stop before any call.
    monkeypatch.setattr("content_build.cli.REPO_ROOT", tmp_path)
    for name in [n for n in os.environ if n.startswith("GEMINI_")]:
        monkeypatch.delenv(name)
    assert main(["build"]) == 2
    out = capsys.readouterr()
    assert "GEMINI_API_KEY" in out.out + out.err
