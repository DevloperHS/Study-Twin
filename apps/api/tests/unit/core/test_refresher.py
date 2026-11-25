from core.refresher import MAX_REFRESHERS, select_refreshers
from core.schemas import ConceptState as S
from core.schemas import PrerequisiteStatus


def pre(cid, state=S.SHAKY, due=False, mastery=0.4, **kw):
    return PrerequisiteStatus(concept_id=cid, name=kw.pop("name", cid), state=state, due=due,
                              mastery=mastery, **kw)


def test_shaky_reason_uses_the_evidence():
    p = pre("chain", name="Chain Rule", source_chapter="Differentiation", wrong=3, total=4)
    [r] = select_refreshers([p])
    assert r.concept_id == "chain"
    assert r.reason == "Chain Rule was shaky in Differentiation (3 wrong of 4). You need it here."


def test_shaky_reason_without_counts_or_chapter_does_not_invent_them():
    [r] = select_refreshers([pre("c", name="Limits")])
    assert r.reason == "Limits was shaky. You need it here."
    [r] = select_refreshers([pre("c", name="Limits", source_chapter="Intro")])
    assert r.reason == "Limits was shaky in Intro. You need it here."


def test_due_reason():
    p = pre("c", name="Limits", state=S.UNDERSTOOD, due=True, days_since_practice=12)
    [r] = select_refreshers([p])
    assert r.reason == "Limits is due for review. You last practised it 12 days ago. You need it here."
    [r] = select_refreshers([pre("c", name="Limits", state=S.SOLID, due=True, days_since_practice=1)])
    assert "1 day ago" in r.reason


def test_due_without_days_is_still_plain():
    [r] = select_refreshers([pre("c", name="Limits", state=S.SOLID, due=True)])
    assert r.reason == "Limits is due for review. You need it here."


def test_healthy_and_unseen_prerequisites_get_no_refresher():
    ps = [pre("a", S.UNDERSTOOD), pre("b", S.SOLID), pre("c", S.NOT_SEEN, due=True)]
    assert select_refreshers(ps) == []


def test_at_most_two_even_if_more_requested():
    ps = [pre(f"c{i}") for i in range(6)]
    assert len(select_refreshers(ps)) == 2
    assert len(select_refreshers(ps, max_count=10)) == MAX_REFRESHERS == 2
    assert len(select_refreshers(ps, max_count=1)) == 1
    assert select_refreshers(ps, max_count=0) == []


def test_shaky_first_then_lowest_mastery():
    ps = [
        pre("due-only", S.UNDERSTOOD, due=True, mastery=0.1),
        pre("shaky-high", mastery=0.6),
        pre("shaky-low", mastery=0.2),
    ]
    assert [r.concept_id for r in select_refreshers(ps)] == ["shaky-low", "shaky-high"]


def test_order_is_stable_on_ties():
    ps = [pre("b"), pre("a")]
    assert [r.concept_id for r in select_refreshers(ps)] == ["a", "b"]
