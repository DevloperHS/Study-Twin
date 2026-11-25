"""Property: whatever the student's state and however topics are opened, a session shows at most 2 refreshers."""

import uuid
from datetime import UTC, datetime, timedelta

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from db.session import ensure_student, student_session
from revision.refreshers import refreshers_for_topic

NOW = datetime(2026, 6, 1, 9, 0, tzinfo=UTC)

prereq = st.fixed_dictionaries({
    "state": st.sampled_from(["not_seen", "shaky", "understood", "none"]),
    "days_ago": st.integers(0, 90),
    "results": st.lists(st.booleans(), min_size=1, max_size=4),
})
# 1-4 topics, each with 0-4 prerequisites; calls open random topics in 1-3 sessions.
topics = st.lists(st.lists(prereq, max_size=4), min_size=1, max_size=4)
calls = st.lists(st.tuples(st.integers(0, 3), st.integers(0, 2)), min_size=1, max_size=10)


@settings(max_examples=25, deadline=None, suppress_health_check=list(HealthCheck))
@given(spec=topics, plan=calls)
def test_never_more_than_two_refreshers_per_session(world, app_engine, spec, plan):
    sid = ensure_student(app_engine, f"auth-{uuid.uuid4()}")
    chapter = world.chapter()
    topic_ids = []
    for i, prereqs in enumerate(spec):
        ids = []
        for j, p in enumerate(prereqs):
            cid = world.concept(f"P{i}-{j}", chapter)
            ids.append(cid)
            if p["state"] == "none":
                continue
            at = NOW - timedelta(days=p["days_ago"])
            if p["state"] == "not_seen":
                world.mastery(sid, cid, "not_seen", mastery=0.0, evidence=0)
                continue
            world.attempts(sid, cid, p["results"], at - timedelta(hours=len(p["results"])))
            strong = p["state"] == "understood"
            world.mastery(sid, cid, p["state"], mastery=0.9 if strong else 0.3, c_passed=strong,
                          evidence=len(p["results"]), last_practised_at=at)
        topic_ids.append(world.concept(f"Topic {i}", world.chapter(), prereqs=ids))
    sessions = [world.session(sid) for _ in range(3)]

    shown_by_session: dict[uuid.UUID, set[uuid.UUID]] = {}
    for topic_index, session_index in plan:
        topic, session_id = topic_ids[topic_index % len(topic_ids)], sessions[session_index]
        with student_session(app_engine, sid) as s:
            out = refreshers_for_topic(s, sid, topic, session_id, NOW)
        assert len(out.refreshers) <= 2
        shown_by_session.setdefault(session_id, set()).update(r.concept_id for r in out.refreshers)

    for session_id in sessions:
        events = [e for e in world.events(sid, "refresher_shown") if e["session_id"] == session_id]
        assert len(events) == len({e["concept_id"] for e in events}) <= 2
        assert shown_by_session.get(session_id, set()) == {e["concept_id"] for e in events}
