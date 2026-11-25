"""Future-topic refreshers: at most 2 per session, honest reasons, never for Not seen."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest

from common.errors import ApiError
from db.session import student_session
from revision.refreshers import refreshers_for_topic

NOW = datetime(2026, 6, 1, 9, 0, tzinfo=timezone.utc)


def open_topic(app_engine, sid, topic, session_id, now=NOW):
    with student_session(app_engine, sid) as s:
        return refreshers_for_topic(s, sid, topic, session_id, now)


def shaky(world, sid, name, chapter, results, mastery=0.3, days_ago=1, **kw):
    cid = world.concept(name, chapter, **kw)
    world.attempts(sid, cid, results, NOW - timedelta(days=days_ago, hours=len(results)))
    world.mastery(sid, cid, "shaky", mastery=mastery, evidence=len(results),
                  last_practised_at=NOW - timedelta(days=days_ago))
    return cid


class Scene:
    """Differentiation concepts feeding Application of Derivatives, as in the PRD."""

    def __init__(self, world, sid):
        self.chapter = world.chapter()
        self.chain = shaky(world, sid, "Chain Rule", self.chapter, [False, False, True, False], mastery=0.2)
        self.power = shaky(world, sid, "Power Rule", self.chapter, [False, True], mastery=0.3)
        self.product = shaky(world, sid, "Product Rule", self.chapter, [False], mastery=0.5)
        self.limits = world.concept("Limits", self.chapter)
        world.attempts(sid, self.limits, [True, True], NOW - timedelta(hours=3))
        world.mastery(sid, self.limits, "understood", mastery=0.9, evidence=2, c_passed=True,
                      last_practised_at=NOW - timedelta(hours=1))
        self.unseen = world.concept("Unseen", self.chapter)
        world.mastery(sid, self.unseen, "not_seen", mastery=0.0, evidence=0)
        self.norow = world.concept("No row", self.chapter)
        self.topic = world.concept(
            "Application of Derivatives", world.chapter(),
            prereqs=[self.chain, self.power, self.product, self.limits, self.unseen, self.norow])


def test_chain_rule_comes_back_with_its_reason(student, world, app_engine):
    sid = student.id
    scene = Scene(world, sid)
    out = open_topic(app_engine, sid, scene.topic, world.session(sid))

    assert [r.concept_id for r in out.refreshers] == [scene.chain, scene.power]  # shaky, weakest first
    assert out.refreshers[0].reason == f"Chain Rule was shaky in {scene.chapter} (3 wrong of 4). You need it here."
    assert out.remaining == 0


def test_not_seen_prerequisites_are_never_refreshed(student, world, app_engine):
    sid = student.id
    chapter = world.chapter()
    unseen = world.concept("Unseen", chapter)
    world.mastery(sid, unseen, "not_seen", mastery=0.0, evidence=0)
    norow = world.concept("No row", chapter)
    topic = world.concept("Topic", world.chapter(), prereqs=[unseen, norow])
    out = open_topic(app_engine, sid, topic, world.session(sid))
    assert out.refreshers == [] and out.remaining == 2


def test_a_due_but_understood_prerequisite_gets_a_due_reason(student, world, app_engine):
    sid = student.id
    old = world.concept("Limits", world.chapter())
    world.attempts(sid, old, [True], NOW - timedelta(days=30))
    world.mastery(sid, old, "understood", mastery=0.9, evidence=1, c_passed=True,
                  last_practised_at=NOW - timedelta(days=30))
    topic = world.concept("Topic", world.chapter(), prereqs=[old])
    (r,) = open_topic(app_engine, sid, topic, world.session(sid)).refreshers
    assert r.reason == "Limits is due for review. You last practised it 30 days ago. You need it here."


def test_repeated_calls_never_show_more_than_two_per_session(student, world, app_engine):
    sid = student.id
    scene = Scene(world, sid)
    session_id = world.session(sid)
    seen = []
    for _ in range(10):
        out = open_topic(app_engine, sid, scene.topic, session_id)
        assert len(out.refreshers) <= 2
        seen.append([r.concept_id for r in out.refreshers])
    assert all(s == seen[0] for s in seen)  # reopening shows the same two again

    # A different topic needing another weak prerequisite gets nothing new this session.
    other_weak = shaky(world, sid, "Other", scene.chapter, [False, False])
    other_topic = world.concept("Other topic", world.chapter(), prereqs=[other_weak])
    assert open_topic(app_engine, sid, other_topic, session_id).refreshers == []

    shown = world.events(sid, "refresher_shown")
    assert len(shown) == 2 and {e["session_id"] for e in shown} == {session_id}
    # A new study session starts a fresh allowance.
    assert len(open_topic(app_engine, sid, other_topic, world.session(sid)).refreshers) == 1


def test_concurrent_calls_cannot_beat_the_cap(student, world, app_engine):
    sid = student.id
    chapter = world.chapter()
    topics = [world.concept(f"Topic {i}", world.chapter(),
                            prereqs=[shaky(world, sid, f"Weak {i}", chapter, [False, False])]) for i in range(6)]
    session_id = world.session(sid)

    with ThreadPoolExecutor(max_workers=12) as pool:
        results = list(pool.map(lambda t: open_topic(app_engine, sid, t, session_id), topics * 2))

    assert all(len(r.refreshers) <= 2 for r in results)
    assert len(world.events(sid, "refresher_shown")) == 2


def test_a_forged_session_id_is_rejected_and_cannot_raise_the_cap(student, other_student, world, app_engine):
    sid = student.id
    scene = Scene(world, sid)
    for forged in (uuid.uuid4(), world.session(other_student.id)):
        with pytest.raises(ApiError) as err:
            open_topic(app_engine, sid, scene.topic, forged)
        assert (err.value.status, err.value.code) == (404, "session_not_found")
    assert world.events(sid, "refresher_shown") == []


def test_shown_event_records_kind_and_topic(student, world, app_engine):
    sid = student.id
    scene = Scene(world, sid)
    example = world.block(scene.chain, "worked_example", "Differentiate (2x+1)^3 step by step.")
    session_id = world.session(sid)
    open_topic(app_engine, sid, scene.topic, session_id)
    first, second = world.events(sid, "refresher_shown")
    assert first["concept_id"] == scene.chain
    assert first["details"]["kind"] == "worked_example"
    assert first["details"]["block_id"] == str(example)
    assert first["details"]["topic"] == str(scene.topic)
    assert second["details"]["kind"] == "lesson_reference"


@pytest.mark.parametrize("blocks, expected", [
    ([], "lesson_reference"),
    (["text"], "short_explanation"),
    (["text", "diagram", "worked_example"], "worked_example"),
    (["diagram", "problem"], "diagram"),
])
def test_kind_follows_the_lesson_blocks_that_exist(student, world, app_engine, blocks, expected):
    sid = student.id
    weak = shaky(world, sid, "Weak", world.chapter(), [False])
    for kind in blocks:
        world.block(weak, kind)
    topic = world.concept("Topic", world.chapter(), prereqs=[weak])
    (r,) = open_topic(app_engine, sid, topic, world.session(sid)).refreshers
    assert r.kind == expected
    assert (r.block_id is None) == (expected == "lesson_reference")


def test_due_only_prerequisite_prefers_a_problem(student, world, app_engine):
    sid = student.id
    old = world.concept("Old", world.chapter())
    world.attempts(sid, old, [True], NOW - timedelta(days=30))
    world.mastery(sid, old, "understood", mastery=0.9, evidence=1, c_passed=True,
                  last_practised_at=NOW - timedelta(days=30))
    world.block(old, "text")
    world.block(old, "problem", "Find f'(x) for x^2 at x = 3.")
    topic = world.concept("Topic", world.chapter(), prereqs=[old])
    (r,) = open_topic(app_engine, sid, topic, world.session(sid)).refreshers
    assert (r.kind, r.body) == ("numerical_problem", "Find f'(x) for x^2 at x = 3.")


def test_a_chapter_can_be_the_topic(student, world, app_engine):
    sid = student.id
    weak = shaky(world, sid, "Weak", world.chapter(), [False])
    chapter = world.chapter()
    world.concept("A", chapter, prereqs=[weak])
    world.concept("B", chapter)
    (r,) = open_topic(app_engine, sid, chapter, world.session(sid)).refreshers
    assert r.concept_id == weak


def test_unknown_topic_is_not_found(student, world, app_engine):
    sid = student.id
    for topic in (uuid.uuid4(), "No such chapter"):
        with pytest.raises(ApiError) as err:
            open_topic(app_engine, sid, topic, world.session(sid))
        assert err.value.status == 404


def test_other_students_weak_spots_are_not_mine(student, other_student, world, app_engine):
    scene = Scene(world, other_student.id)
    out = open_topic(app_engine, student.id, scene.topic, world.session(student.id))
    assert out.refreshers == []
