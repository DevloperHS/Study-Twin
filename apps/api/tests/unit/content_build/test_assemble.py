import json

import pytest
from content_topic.loader import load_tree
from content_topic.validate import validate_tree
from content_topic.models import Chapter

from content_build.assemble import ApprovalLeak, assert_not_approved, build_files, write_chapters
from content_build.spec import ChapterSpec, ConceptSpec

from tests.unit.content_build.builders import OVERVIEW, record

SRC = [{"title": "Ref", "url": "https://example.org", "note": "reference only"}]


def cs(cid, prereqs=()):
    return ConceptSpec(id=cid, name=cid.upper(), difficulty=2, prerequisites=list(prereqs), sources=SRC, brief="b")


ONE = ChapterSpec(id="one", subject="maths", title="One", leads_to="x",
                  concepts=[cs("m.a"), cs("m.b", ["m.a"]), cs("m.c", ["m.a", "m.b"]), cs("m.d"), cs("m.e")])
TWO = ChapterSpec(id="two", subject="maths", title="Two", leads_to="y",
                  concepts=[cs("n.a", ["m.b"]), cs("n.b", ["n.a"]), cs("n.c"), cs("n.d"), cs("n.e")])


def records(chapter, ids, state="done"):
    return {i: record(i, chapter.id, state) for i in ids}


def test_written_files_pass_the_real_validator(tmp_path):
    recs = {**records(ONE, ["m.a", "m.b", "m.c"]), **records(TWO, ["n.a"])}
    written = write_chapters(tmp_path, [ONE, TWO], {"one": OVERVIEW, "two": OVERVIEW}, recs)
    assert sorted(p.parent.name for p in written if p.name == "chapter.json") == ["one", "two"]
    assert validate_tree(tmp_path) == []


def test_everything_is_checks_passed_and_nobody_is_named_approver(tmp_path):
    write_chapters(tmp_path, [ONE], {"one": OVERVIEW}, records(ONE, ["m.a", "m.b"]))
    bundles, problems = load_tree(tmp_path)
    assert problems == []
    b = bundles[0]
    items = [b.chapter, *b.chapter.concepts, *b.lessons.blocks, *b.questions.questions]
    assert items and all(i.status == "checks_passed" and i.approved_by is None and i.approved_at is None for i in items)
    raw = "".join(p.read_text() for p in (tmp_path / "maths" / "one").glob("*.json"))
    assert '"approved"' not in raw and "approved_by\": null" in raw


def test_only_finished_concepts_are_written_and_edges_to_missing_ones_are_dropped(tmp_path):
    recs = {**records(ONE, ["m.a", "m.c"]), **records(ONE, ["m.b"], state="held")}
    write_chapters(tmp_path, [ONE], {"one": OVERVIEW}, recs)
    chapter = json.loads((tmp_path / "maths" / "one" / "chapter.json").read_text())
    ids = [c["id"] for c in chapter["concepts"]]
    assert ids == ["m.a", "m.c"]
    assert chapter["concepts"][1]["prerequisites"] == ["m.a"]
    assert validate_tree(tmp_path) == []


def test_a_chapter_with_no_finished_concept_writes_nothing(tmp_path):
    assert write_chapters(tmp_path, [ONE], {"one": OVERVIEW}, {}) == []
    assert not (tmp_path / "maths").exists()


def test_a_chapter_without_its_overview_yet_is_not_written(tmp_path):
    assert write_chapters(tmp_path, [ONE], {}, records(ONE, ["m.a"])) == []


def test_ids_are_stable_and_beliefs_are_shared_by_name(tmp_path):
    rec = record("m.a", "one")
    # two wrong options of question A name the same belief: one belief, two links
    same = rec.questions[0].model_copy(update={"wrong_beliefs": [
        w.model_copy(update={"belief_name": "Same Belief"}) for w in rec.questions[0].wrong_beliefs]})
    rec = rec.model_copy(update={"questions": [same, *rec.questions[1:]]})
    files = build_files(ONE, OVERVIEW, {"m.a": rec}, {"m.a"})
    keys = {k.question: k for k in files.keys.keys}
    assert [q.id for q in files.questions.questions] == ["m.a.a", "m.a.b", "m.a.c"]
    assert [b.id for b in files.lessons.blocks] == ["m.a.b01", "m.a.b02"]
    assert len(set(keys["m.a.a"].option_beliefs.values())) == 1
    assert len({b.id for b in files.keys.beliefs}) == len(files.keys.beliefs)


def test_numeric_key_comes_from_a_valued_claim_with_no_option():
    from content_build.drafts import Claim

    rec = record("m.a", "one")
    claim = Claim(option="", kind="value", expr="x**2", var="x", claimed="9", at="x=3", order=0, tolerance=0.01,
                  unit="m")
    a = rec.questions[0].model_copy(update={"claims": [claim]})
    rec = rec.model_copy(update={"questions": [a, *rec.questions[1:]]})
    files = build_files(ONE, OVERVIEW, {"m.a": rec}, {"m.a"})
    key = next(k for k in files.keys.keys if k.question == "m.a.a")
    assert (key.numeric_key.value, key.numeric_key.unit, key.numeric_key.tolerance) == (9.0, "m", 0.01)


def test_the_status_guard_refuses_an_approved_item():
    files = build_files(ONE, OVERVIEW, {"m.a": record("m.a", "one")}, {"m.a"})
    assert_not_approved(files)  # clean output passes
    bad = files.chapter.model_copy(update={"status": "approved", "approved_by": "Someone"})
    with pytest.raises(ApprovalLeak):
        assert_not_approved(files._replace(chapter=bad))
    bad_block = files.lessons.blocks[0].model_copy(update={"status": "approved"})
    lessons = files.lessons.model_copy(update={"blocks": [bad_block]})
    with pytest.raises(ApprovalLeak):
        assert_not_approved(files._replace(lessons=lessons))
    named = files.questions.questions[0].model_copy(update={"approved_by": "X"})
    with pytest.raises(ApprovalLeak):
        assert_not_approved(files._replace(questions=files.questions.model_copy(update={"questions": [named]})))


def test_the_pipeline_has_no_code_path_that_writes_approved():
    import pathlib

    import content_build

    for path in pathlib.Path(content_build.__file__).parent.glob("*.py"):
        source = path.read_text(encoding="utf-8")
        assert 'status="approved"' not in source and "status='approved'" not in source, path.name
        assert 'status": "approved' not in source, path.name


def test_chapter_model_round_trips(tmp_path):
    write_chapters(tmp_path, [ONE], {"one": OVERVIEW}, records(ONE, ["m.a"]))
    raw = json.loads((tmp_path / "maths" / "one" / "chapter.json").read_text())
    assert Chapter.model_validate(raw).concepts[0].sources[0].url == "https://example.org"
