"""Privacy guard: no emails or phone numbers go to the AI provider (PRD 2.11, 4.11)."""

from __future__ import annotations

import re

from llm.errors import PrivacyViolation

_EMAIL = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}")

# A phone number is a run of digits that may be split by spaces, dots, dashes or brackets,
# with an optional leading plus, holding 10 to 15 digits. Plain numbers such as 2026,
# 3.14159 or 1,000,000 do not match. A long unbroken digit run of 10+ counts as a phone.
_PHONE_CANDIDATE = re.compile(r"(?<![\w.])\+?\(?\d[\d\s().\-]{8,}\d(?![\w])")

# Ids from uuid4(): their last group can be 12 digits, which is not a phone number.
_UUID = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")

_ANON_ID = re.compile(r"[A-Za-z0-9_\-]{8,64}")


def _looks_like_phone(candidate: str) -> bool:
    digits = re.sub(r"\D", "", candidate)
    if not 10 <= len(digits) <= 15:
        return False
    # Decimals like 0.123456789012 are numbers, not phones.
    if re.fullmatch(r"\d*\.\d+", candidate.strip()):
        return False
    return True


def contains_personal_data(text: str) -> str | None:
    """Return "email" or "phone" if the text holds one, else None."""
    if _EMAIL.search(text):
        return "email"
    for m in _PHONE_CANDIDATE.finditer(_UUID.sub(" ", text)):
        if _looks_like_phone(m.group()):
            return "phone"
    return None


def ensure_no_personal_data(*texts: str | None) -> None:
    """Raise PrivacyViolation if any text holds an email or phone number."""
    for text in texts:
        if text and (found := contains_personal_data(text)):
            raise PrivacyViolation(found)


def validate_anon_id(anon_id: str) -> str:
    """The client takes an opaque id (for example a UUID), never a name or email."""
    if not _ANON_ID.fullmatch(anon_id):
        raise PrivacyViolation("identifier that is not an anonymous id")
    return anon_id
