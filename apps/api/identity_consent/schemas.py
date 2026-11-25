"""Request and response models. No model has a student id: it comes only from the token."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator


class _Strict(BaseModel):
    model_config = ConfigDict(extra="ignore")


class DataItem(BaseModel):
    item: str
    why: str


class PolicyOut(BaseModel):
    version: str
    data_kept: list[DataItem]
    ai_notice: str
    rights_notice: str


class ConsentIn(_Strict):
    policy_version: str
    ai_processing_acknowledged: bool


class ConsentOut(BaseModel):
    policy_version: str
    accepted_at: datetime
    ai_processing_acknowledged: bool


class ConsentStatusOut(BaseModel):
    policy: PolicyOut
    consented: bool
    consent: ConsentOut | None


Subject = Literal["Physics", "Chemistry", "Maths", "Biology"]


class SubjectsBody(_Strict):
    """Used for both the request and the response."""

    subjects: list[Subject]

    @field_validator("subjects")
    @classmethod
    def _no_duplicates(cls, value: list[str]) -> list[str]:
        if len(set(value)) != len(value):
            raise ValueError("each subject only once")
        return value


class PreferencesIn(_Strict):
    question_frequency: Literal["after_few_lines", "after_each_topic", "after_section", "off"]


class PreferencesOut(BaseModel):
    question_frequency: str  # what applies now: "off" while the temporary override holds
    saved_frequency: str  # what comes back when "off" ends
    off_until: datetime | None


class DeleteOut(BaseModel):
    deleted: bool
    deleted_at: datetime
    rows_deleted: dict[str, int]
