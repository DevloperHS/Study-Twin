"""What the behaviour profile holds: counts, durations and ids. Never a verdict about the student."""

from pydantic import BaseModel, ConfigDict


class Out(BaseModel):
    model_config = ConfigDict(extra="forbid")


class PageStats(Out):
    page: int
    seconds: int  # time the notes page was on screen while the student was active
    taps: int
    slider_moves: int
    rotations: int
    lens_opens: int  # times the explain panel was opened on this page


class TierStats(Out):
    tier: str
    answered: int
    correct: int
    median_answer_ms: int | None


class QuestionStats(Out):
    question_id: str
    tier: str
    attempts: int
    last_correct: bool
    last_answer_ms: int
    last_review_ms: int


class QuizStats(Out):
    answered: int
    correct: int
    runs_finished: int
    median_answer_ms: int | None
    median_review_ms: int | None
    by_tier: list[TierStats]


class Evidence(Out):
    """How many events the profile rests on, so a reader can see how little or much it is."""

    notes_events: int
    quiz_answers: int
    quiz_finishes: int


class BehaviourProfile(Out):
    chapter_id: str
    pages_total: int
    pages_seen: list[int]
    notes_seconds: int
    pages: list[PageStats]
    quiz: QuizStats
    questions: list[QuestionStats]
    evidence: Evidence


class ChapterCoverage(Out):
    """How much of a chapter's notes the student opened. The progress bar reads this."""

    chapter_id: str
    pages_total: int
    pages_seen: int
    percent: int
    notes_seconds: int


class CoverageOut(Out):
    chapters: list[ChapterCoverage]


class Baseline(Out):
    """The student's own usual pace, from their OTHER chapters. A median is None until there is enough history."""

    page_seconds_median: int | None
    answer_ms_median: int | None
    pages_observed: int
    answers_observed: int


class Flag(Out):
    """A hint with the numbers behind it. Never shown to the student as a verdict."""

    on: bool
    items: list[int | str]  # page numbers or question ids the flag points at
    facts: dict[str, int | None]
    basis: str  # "own" when compared with the student's baseline, "floor" when a fixed starting value was used


class Flags(Out):
    unseen_pages: Flag
    skimmed: Flag
    lingered: Flag
    guess_prone: Flag
    fast_and_wrong: Flag
