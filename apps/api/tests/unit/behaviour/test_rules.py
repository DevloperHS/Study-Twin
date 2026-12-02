"""Baseline (the student's own usual pace in their other chapters) and flags (hints with the numbers behind them)."""

from datetime import UTC, datetime, timedelta

from behaviour.fold import EventFact, fold_profile
from behaviour.rules import ANSWER_FLOOR_MS, PAGE_FLOOR_S, build_baseline, compute_flags

T0 = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
_ids = iter(range(1, 100_000))
BOOKS = {"electrostatics": "electrostatics", "magnetism": "magnetism"}


def pages(chapter, per_page: dict[int, int], extra=()):
    ev = [EventFact(next(_ids), "notes_activity", T0 + timedelta(seconds=next(_ids)),
                    {"book": BOOKS[chapter], "page": p, "action": "page_viewed", "count": s}) for p, s in per_page.items()]
    return ev + list(extra)


def act(chapter, page, action, count):
    return EventFact(next(_ids), "notes_activity", T0 + timedelta(seconds=next(_ids)),
                     {"book": BOOKS[chapter], "page": page, "action": action, "count": count})


def answers(chapter, spec):
    """spec: list of (correct, answer_ms)"""
    return [EventFact(next(_ids), "quiz_answered", T0 + timedelta(seconds=next(_ids)), {
        "chapter_id": chapter, "question_id": f"q-{i}", "tier": "normal", "correct": c, "answer_ms": ms, "review_ms": 1000})
        for i, (c, ms) in enumerate(spec)]


def profile(chapter, events):
    return fold_profile(chapter, events)


# ---------- baseline ----------
def test_no_other_chapters_means_no_baseline():
    b = build_baseline([])
    assert (b.page_seconds_median, b.answer_ms_median, b.pages_observed, b.answers_observed) == (None, None, 0, 0)


def test_too_little_history_gives_no_baseline_number():
    b = build_baseline([profile("magnetism", pages("magnetism", {1: 40, 2: 50}) + answers("magnetism", [(True, 5000)] * 5))])
    assert b.page_seconds_median is None and b.answer_ms_median is None
    assert (b.pages_observed, b.answers_observed) == (2, 5)  # the counts are still shown


def test_enough_history_gives_the_students_own_medians():
    other = profile("magnetism", pages("magnetism", {p: 30 + p for p in range(1, 8)}) + answers("magnetism", [(True, 4000 + 100 * i) for i in range(16)]))
    b = build_baseline([other])
    assert b.page_seconds_median == 34 and b.answer_ms_median == 4700 and (b.pages_observed, b.answers_observed) == (7, 16)


# ---------- flags ----------
def test_unseen_pages_are_listed():
    f = compute_flags(profile("electrostatics", pages("electrostatics", {1: 30, 3: 30})), build_baseline([]))
    assert f.unseen_pages.on and f.unseen_pages.items == [2, 4, 5, 6] and f.unseen_pages.facts == {"seen": 2, "total": 6}


def test_nothing_unseen_when_every_page_was_opened():
    f = compute_flags(profile("electrostatics", pages("electrostatics", {p: 30 for p in range(1, 7)})), build_baseline([]))
    assert not f.unseen_pages.on and f.unseen_pages.items == []


def test_skimmed_uses_the_floor_without_a_baseline():
    quick = profile("electrostatics", pages("electrostatics", {1: 4, 2: 5, 3: 6, 4: 5}))
    f = compute_flags(quick, build_baseline([]))
    assert f.skimmed.on and f.skimmed.basis == "floor" and f.skimmed.facts == {"pages_seen": 4, "median_seconds": 5, "reference_seconds": PAGE_FLOOR_S}


def test_skimmed_needs_three_pages_and_is_not_set_for_a_normal_pace():
    assert not compute_flags(profile("electrostatics", pages("electrostatics", {1: 3, 2: 3})), build_baseline([])).skimmed.on
    assert not compute_flags(profile("electrostatics", pages("electrostatics", {1: 25, 2: 30, 3: 28})), build_baseline([])).skimmed.on


def test_skimmed_compares_with_the_students_own_baseline():
    base = build_baseline([profile("magnetism", pages("magnetism", {p: 120 for p in range(1, 8)}))])  # a slow reader: 120 s a page
    p = profile("electrostatics", pages("electrostatics", {1: 40, 2: 45, 3: 50}))  # 45 s is fine for most students, quick for this one
    f = compute_flags(p, base)
    assert f.skimmed.on and f.skimmed.basis == "own" and f.skimmed.facts["reference_seconds"] == 120


def test_lingered_page_by_time_and_by_explain_opens():
    ev = pages("electrostatics", {1: 30, 2: 200, 3: 35}) + [act("electrostatics", 3, "lens_opened", 2)]
    f = compute_flags(profile("electrostatics", ev), build_baseline([]))
    assert f.lingered.on and f.lingered.items == [2, 3]


def test_not_lingered_below_the_sixty_second_floor():
    f = compute_flags(profile("electrostatics", pages("electrostatics", {1: 5, 2: 55})), build_baseline([]))
    assert not f.lingered.on


def test_guess_prone_needs_many_fast_wrong_answers():
    fast = [(False, 900)] * 6 + [(True, 1200)] * 2 + [(False, 8000)] * 2
    f = compute_flags(profile("electrostatics", answers("electrostatics", fast)), build_baseline([]))
    assert f.guess_prone.on and f.guess_prone.facts["answered"] == 10 and f.guess_prone.facts["fast"] == 8


def test_not_guess_prone_when_fast_answers_are_right_or_there_are_few():
    quick_and_right = [(True, 900)] * 10
    assert not compute_flags(profile("electrostatics", answers("electrostatics", quick_and_right)), build_baseline([])).guess_prone.on
    assert not compute_flags(profile("electrostatics", answers("electrostatics", [(False, 500)] * 5)), build_baseline([])).guess_prone.on


def test_fast_and_wrong_lists_the_questions():
    spec = [(False, 1000), (False, 1500), (False, 2000), (True, 1000), (False, 9000)]
    f = compute_flags(profile("electrostatics", answers("electrostatics", spec)), build_baseline([]))
    assert f.fast_and_wrong.on and f.fast_and_wrong.items == ["q-0", "q-1", "q-2"]
    assert f.fast_and_wrong.facts["reference_ms"] == ANSWER_FLOOR_MS


def test_fast_and_wrong_needs_three():
    f = compute_flags(profile("electrostatics", answers("electrostatics", [(False, 500), (False, 600), (True, 700)])), build_baseline([]))
    assert not f.fast_and_wrong.on


def test_a_student_with_no_activity_has_only_unseen_pages():
    f = compute_flags(profile("electrostatics", []), build_baseline([]))
    assert f.unseen_pages.on and not (f.skimmed.on or f.lingered.on or f.guess_prone.on or f.fast_and_wrong.on)


def test_flags_are_deterministic():
    p = profile("electrostatics", pages("electrostatics", {1: 4, 2: 5, 3: 90}) + answers("electrostatics", [(False, 700)] * 9))
    b = build_baseline([])
    assert compute_flags(p, b) == compute_flags(p, b)


def test_a_page_with_many_taps_counts_as_lingered_even_if_read_quickly():
    ev = pages("electrostatics", {1: 30, 2: 25, 3: 30}) + [act("electrostatics", 2, "tapped", 5), act("electrostatics", 3, "tapped", 4)]
    f = compute_flags(profile("electrostatics", ev), build_baseline([]))
    assert f.lingered.on and f.lingered.items == [2]  # 5 taps counts, 4 does not


def test_taps_add_up_across_events_on_a_page():
    ev = pages("electrostatics", {1: 30}) + [act("electrostatics", 1, "tapped", 3), act("electrostatics", 1, "tapped", 2)]
    assert compute_flags(profile("electrostatics", ev), build_baseline([])).lingered.items == [1]


def test_taps_give_the_threshold_in_the_facts():
    f = compute_flags(profile("electrostatics", pages("electrostatics", {1: 30}) + [act("electrostatics", 1, "tapped", 6)]), build_baseline([]))
    assert f.lingered.facts["threshold_taps"] == 5
