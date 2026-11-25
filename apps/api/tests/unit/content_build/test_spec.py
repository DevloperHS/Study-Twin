import pytest
from content_build.chain_maths import MATHS_CHAIN
from content_build.spec import (
    ChapterSpec,
    ConceptSpec,
    chain_problems,
    concept_index,
    ordered_concepts,
)

SRC = [{"title": "NCERT Maths XII, Application of Derivatives", "url": None, "note": "reference only"}]


def _c(cid, prereqs=()):
    return ConceptSpec(id=cid, name=cid, difficulty=2, prerequisites=list(prereqs), sources=SRC, brief="b")


def _chapter(cid, concepts):
    return ChapterSpec(id=cid, subject="maths", title=cid, concepts=concepts, leads_to="x")


def test_ordered_concepts_puts_prerequisites_first_across_chapters():
    a = _chapter("one", [_c("c.a"), _c("c.b", ["c.a"])])
    b = _chapter("two", [_c("c.c", ["c.b", "c.a"])])
    ids = [c.id for _, c in ordered_concepts([a, b])]
    assert ids.index("c.a") < ids.index("c.b") < ids.index("c.c")


def test_cycle_and_unknown_and_count_are_reported():
    ch = _chapter("one", [_c("c.a", ["c.b"]), _c("c.b", ["c.a"]), _c("c.z", ["c.nope"])])
    problems = " ".join(chain_problems([ch]))
    assert "cycle" in problems and "c.nope" in problems and "concepts" in problems


def test_missing_sources_reported():
    bad = ConceptSpec(id="c.a", name="a", difficulty=2, prerequisites=[], sources=[], brief="b")
    assert any("sources" in p for p in chain_problems([_chapter("one", [bad])]))


def test_concept_index_finds_chapter_of_each_concept():
    a = _chapter("one", [_c("c.a")])
    assert concept_index([a])["c.a"][0].id == "one"


def test_maths_chain_is_sound():
    assert chain_problems(MATHS_CHAIN) == []


def test_maths_chain_shape_matches_the_prd():
    diff, appl = MATHS_CHAIN
    assert (diff.id, appl.id) == ("differentiation", "application-of-derivatives")
    assert 5 <= len(diff.concepts) <= 8 and 5 <= len(appl.concepts) <= 8
    assert "maths.diff.chain-rule" in {c.id for c in diff.concepts}


def test_chain_rule_is_a_prerequisite_of_rates_and_optimisation():
    by_id = {c.id: c for ch in MATHS_CHAIN for c in ch.concepts}
    users = {c.id for c in by_id.values() if "maths.diff.chain-rule" in c.prerequisites}
    assert any("rate" in i for i in users)
    assert any("optimis" in i for i in users)


def test_every_concept_has_references_and_none_reproduce_text():
    for ch in MATHS_CHAIN:
        for c in ch.concepts:
            assert len(c.sources) >= 2, c.id
            assert all(s["title"] for s in c.sources)
            assert len(c.brief) < 400  # a short pointer for the writer, not a copied passage


def test_difficulty_is_one_to_five():
    with pytest.raises(ValueError):
        ConceptSpec(id="c.a", name="a", difficulty=9, prerequisites=[], sources=SRC, brief="b")
