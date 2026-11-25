"""prerequisites_map feeds core.root_cause. Tested against real rows and the real core function."""

from sqlalchemy.orm import Session

from content_topic.graph import prerequisites_map
from content_topic.ids import chapter_uuid, concept_uuid
from content_topic.importer import import_tree
from core.root_cause import find_root_cause
from tests.integration.content_topic.conftest import approve_everything
from tests.unit.content_topic.builders import edit_json

DIFF, APPS = chapter_uuid("maths", "mini-diff"), chapter_uuid("maths", "mini-apps")


def cid(name: str) -> str:
    return str(concept_uuid(name))


def test_map_has_the_chapters_concepts_and_everything_below_them(owner_engine, content_root):
    approve_everything(content_root)
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s:
        got = prerequisites_map(s, [APPS])
    assert got == {
        cid("fx.max-min"): [cid("fx.chain")],
        cid("fx.motion"): [cid("fx.slope")],
        cid("fx.chain"): [cid("fx.slope")],
        cid("fx.slope"): [cid("fx.rate")],
        cid("fx.rate"): [],
    }


def test_one_chapter_alone_and_string_ids(owner_engine, content_root):
    approve_everything(content_root)
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s:
        got = prerequisites_map(s, [str(DIFF)])
    assert set(got) == {cid("fx.rate"), cid("fx.slope"), cid("fx.chain")}
    assert prerequisites_map(Session(owner_engine), []) == {}


def test_unapproved_concepts_are_left_out(owner_engine, content_root):
    approve_everything(content_root)
    edit_json(content_root / "maths/mini-diff", "chapter",
              lambda c: c["concepts"][1].update(status="checks_passed", approved_by=None))
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s:
        got = prerequisites_map(s, [DIFF])
    assert cid("fx.slope") not in got and got[cid("fx.chain")] == []


def test_root_cause_walks_the_map(owner_engine, content_root):
    approve_everything(content_root)
    import_tree(owner_engine, content_root)
    with Session(owner_engine) as s:
        prerequisites = prerequisites_map(s, [APPS])
    result = find_root_cause(cid("fx.max-min"), prerequisites, {cid("fx.chain"): True, cid("fx.slope"): True,
                                                                cid("fx.rate"): False})
    assert result.root == cid("fx.slope") and result.complete
