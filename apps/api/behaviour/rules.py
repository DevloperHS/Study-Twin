"""Pure rules: the student's own baseline and the flags for one chapter. No database, no clock, no randomness.

A flag is a hint with the numbers behind it. It is compared with the student's own usual pace from their other chapters,
and with a fixed starting value only while there is not enough history. Nothing here changes mastery or labels a student.
"""

from collections.abc import Sequence
from statistics import median_low

from behaviour.schemas import Baseline, BehaviourProfile, Flag, Flags

# Enough history for a baseline number.
MIN_PAGES = 5
MIN_ANSWERS = 15
# Fixed starting values, used only without a baseline.
PAGE_FLOOR_S = 20
ANSWER_FLOOR_MS = 6000
# skimmed: three or more pages opened, and a median time per page under half the usual.
SKIM_MIN_PAGES = 3
SKIM_RATIO = 0.5
# lingered: a page far above the usual, the explain panel opened at least twice on it, or at least 5 taps on it.
LINGER_MIN_S = 60
LINGER_RATIO = 2
LINGER_LENS = 2
LINGER_TAPS = 5  # a starting value to tune with real data
# guess_prone: at least 8 answers, half or more answered very fast, and half or fewer of those fast ones right.
GUESS_MIN_ANSWERS = 8
GUESS_RATIO = 0.4
GUESS_FAST_SHARE = 0.5
GUESS_ACCURACY = 0.5
# fast_and_wrong: at least 3 wrong answers given faster than half the usual time.
FAST_WRONG_RATIO = 0.5
FAST_WRONG_MIN = 3


def build_baseline(others: Sequence[BehaviourProfile]) -> Baseline:
    """`others` are the same student's profiles for their other chapters."""
    seconds = [p.seconds for o in others for p in o.pages if p.seconds > 0]
    answer_ms = [q.last_answer_ms for o in others for q in o.questions]
    return Baseline(
        page_seconds_median=median_low(seconds) if len(seconds) >= MIN_PAGES else None,
        answer_ms_median=median_low(answer_ms) if len(answer_ms) >= MIN_ANSWERS else None,
        pages_observed=len(seconds), answers_observed=len(answer_ms))


def compute_flags(profile: BehaviourProfile, baseline: Baseline) -> Flags:
    page_ref, page_basis = (baseline.page_seconds_median, "own") if baseline.page_seconds_median is not None else (PAGE_FLOOR_S, "floor")
    ans_ref, ans_basis = (baseline.answer_ms_median, "own") if baseline.answer_ms_median is not None else (ANSWER_FLOOR_MS, "floor")

    seen = set(profile.pages_seen)
    unseen = [p for p in range(1, profile.pages_total + 1) if p not in seen]
    unseen_pages = Flag(on=bool(unseen), items=unseen, facts={"seen": len(seen), "total": profile.pages_total}, basis="floor")

    read = [p.seconds for p in profile.pages if p.seconds > 0]
    med = median_low(read) if read else None
    skimmed = Flag(on=len(profile.pages_seen) >= SKIM_MIN_PAGES and med is not None and med < SKIM_RATIO * page_ref, items=[],
                   facts={"pages_seen": len(profile.pages_seen), "median_seconds": med, "reference_seconds": page_ref}, basis=page_basis)

    linger_at = max(LINGER_MIN_S, LINGER_RATIO * page_ref)
    lingered_pages = [p.page for p in profile.pages if p.seconds >= linger_at or p.lens_opens >= LINGER_LENS or p.taps >= LINGER_TAPS]
    lingered = Flag(on=bool(lingered_pages), items=lingered_pages, facts={"threshold_seconds": int(linger_at), "threshold_taps": LINGER_TAPS}, basis=page_basis)

    qs = profile.questions
    fast = [q for q in qs if q.last_answer_ms < GUESS_RATIO * ans_ref]
    fast_right = sum(1 for q in fast if q.last_correct)
    guess = Flag(
        on=len(qs) >= GUESS_MIN_ANSWERS and len(fast) / len(qs) >= GUESS_FAST_SHARE and fast_right / len(fast) <= GUESS_ACCURACY,
        items=[], facts={"answered": len(qs), "fast": len(fast), "fast_right": fast_right, "reference_ms": ans_ref}, basis=ans_basis)

    quick_wrong = sorted(q.question_id for q in qs if not q.last_correct and q.last_answer_ms < FAST_WRONG_RATIO * ans_ref)
    fast_wrong = Flag(on=len(quick_wrong) >= FAST_WRONG_MIN, items=quick_wrong if len(quick_wrong) >= FAST_WRONG_MIN else [],
                      facts={"count": len(quick_wrong), "reference_ms": ans_ref}, basis=ans_basis)

    return Flags(unseen_pages=unseen_pages, skimmed=skimmed, lingered=lingered, guess_prone=guess, fast_and_wrong=fast_wrong)
