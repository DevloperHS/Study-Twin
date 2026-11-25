"""The consent text. Bump POLICY_VERSION whenever it changes: every student is then asked again."""

POLICY_VERSION = "2026-11-v1"

# What we keep, and the reason for each item (PRD 2.11: a clear reason for every item).
DATA_KEPT = [
    {"item": "Your sign-in id", "why": "To know which account is yours."},
    {"item": "The subjects you choose", "why": "To show you the right chapters."},
    {"item": "Your answers, how sure you were, and how long you took",
     "why": "To work out what you know and what to revise next."},
    {"item": "Your notes and the text you selected", "why": "So you can find them again."},
    {"item": "What you opened and when", "why": "To plan revision and keep the app working."},
    {"item": "Your settings", "why": "So the app works the way you chose."},
]

AI_NOTICE = (
    "AI answers in this app are made by Google Gemini. What you send to the AI (the lesson text, "
    "your selection or your answer, and an anonymous id) may be used by Google to improve its "
    "products, and people at Google may read it. We never send your name, email or phone number."
)

RIGHTS_NOTICE = "You can export or delete everything we keep about you at any time."
