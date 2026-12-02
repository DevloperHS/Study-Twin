"""Database settings and the shared value lists used by models and migrations."""

import os

from sqlalchemy.engine import URL, make_url

# One embedding size for the whole app. llm/config.py reuses this constant.
# Changing it needs a new migration (the saved_notes column and HNSW index).
EMBEDDING_DIM = 768

APP_ROLE = "studytwin_app"
STUDENT_SETTING = "app.student_id"

DEFAULT_OWNER_URL = "postgresql+psycopg://studytwin:studytwin@localhost:54329/studytwin"
DEFAULT_TEST_URL = "postgresql+psycopg://studytwin:studytwin@localhost:54329/studytwin_test"

CONTENT_STATUSES = ("draft", "checks_passed", "approved", "pulled")
QUESTION_PURPOSES = ("A", "B", "C")
QUESTION_KINDS = ("mcq", "msq")
MASTERY_STATES = ("not_seen", "shaky", "understood", "solid")
CONFIDENCE_LEVELS = ("guessing", "fairly_sure", "certain")
MISCONCEPTION_STATUSES = ("hypothesis", "confirmed", "resolved", "challenged")
SESSION_STATUSES = ("active", "paused", "completed", "interrupted")
REVISION_STATUSES = ("pending", "done", "skipped")
REPORT_TARGETS = ("question", "lesson_block", "explanation", "diagnosis", "other")
REPORT_STATUSES = ("open", "reviewing", "resolved", "rejected")
AGE_BANDS = ("under_13", "13_15", "16_17", "18_plus")
NOTE_KINDS = ("explanation", "formula", "example", "diagram", "doubt", "question")
NOTE_SOURCES = ("tap", "pencil", "quiz", "manual")
NOTE_STATUSES = ("open", "resolved")
EXPLAIN_LEVELS = ("basic", "standard", "advanced")
EXPLAIN_VARIANTS = ("default", "simpler", "steps", "example")
EVENT_TYPES = (
    "lesson_block_opened",
    "text_selected",
    "explain_requested",
    "note_saved",
    "question_answered",
    "diagnostic_answered",
    "session_started",
    "session_ended",
    "report_filed",
    "refresher_shown",
    "diagnosis_challenged",
    "widget_interacted",
    "notes_activity",
    "quiz_answered",
    "quiz_finished",
    "doubt_marked",
    "short_note_generated",
)


def owner_url() -> str:
    """Owner role URL. Used for migrations and the content importer only."""
    return os.environ.get("ALEMBIC_DATABASE_URL") or os.environ.get("DATABASE_URL", DEFAULT_OWNER_URL)


def test_owner_url() -> str:
    return os.environ.get("TEST_DATABASE_URL", DEFAULT_TEST_URL)


def app_password() -> str:
    """Password of the app role. The dev default is public: set APP_DB_PASSWORD anywhere shared."""
    return os.environ.get("APP_DB_PASSWORD", APP_ROLE)


def app_url(owner: str | URL | None = None) -> URL:
    """URL for the non-superuser app role. Derived from the owner URL unless APP_DATABASE_URL is set."""
    explicit = os.environ.get("APP_DATABASE_URL")
    if owner is None and explicit:
        return make_url(explicit)
    return make_url(owner or owner_url()).set(username=APP_ROLE, password=app_password())
