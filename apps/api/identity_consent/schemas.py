"""Request and response models. No model has a student id: it comes only from the token."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict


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
