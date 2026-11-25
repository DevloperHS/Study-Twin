import uuid

import pytest

from llm.errors import PrivacyViolation
from llm.privacy import (
    contains_personal_data,
    ensure_no_personal_data,
    validate_anon_id,
)


@pytest.mark.parametrize(
    "text",
    [
        "mail me at asha.rao@example.com please",
        "ASHA+tag@sub.school.co.in",
        "x@y.io",
    ],
)
def test_emails_are_found(text):
    assert contains_personal_data(text) == "email"


@pytest.mark.parametrize(
    "text",
    [
        "call 9876543210 now",
        "+91 98765 43210",
        "+91-98765-43210",
        "(022) 2345 6789",
        "098.765.4321",
        "phone: 1 800 555 0199",
    ],
)
def test_phones_are_found(text):
    assert contains_personal_data(text) == "phone"


@pytest.mark.parametrize(
    "text",
    [
        "The derivative of x^2 is 2x.",
        "In 2026 the value was 3.14159 or 1,000,000.",
        "Take g = 9.80665 m/s^2 and c = 299792458 m/s",  # 9 digits, a constant
        "Question 12, option 3, marks 4",
        "Use the chain rule: d/dx f(g(x)) = f'(g(x)) g'(x)",
        "0.1234567890123",
        "",
    ],
)
def test_normal_lesson_text_passes(text):
    assert contains_personal_data(text) is None
    ensure_no_personal_data(text)


def test_ensure_raises_without_echoing_the_value():
    with pytest.raises(PrivacyViolation) as e:
        ensure_no_personal_data("fine", None, "write to a@b.com")
    assert e.value.found == "email"
    assert "a@b.com" not in str(e.value)


def test_anon_id_accepts_uuid_and_rejects_names_and_emails():
    uid = str(uuid.uuid4())
    assert validate_anon_id(uid) == uid
    for bad in ["asha@example.com", "Asha Rao", "short", "", "x" * 65, "9876543210 "]:
        with pytest.raises(PrivacyViolation):
            validate_anon_id(bad)


def test_uuid_with_all_digit_last_group_is_not_a_phone_number():
    # Real ids from uuid4() end in 12 digits about once in 280 times.
    assert contains_personal_data("note 3f2b8c1e-5a4d-4e7b-9c3a-123456789012 saved") is None
    assert contains_personal_data("3f2b8c1e-5a4d-4e7b-9c3a-123456789012") is None


def test_phone_next_to_a_uuid_is_still_caught():
    assert contains_personal_data("id 3f2b8c1e-5a4d-4e7b-9c3a-123456789012 call 98765 43210") == "phone"
