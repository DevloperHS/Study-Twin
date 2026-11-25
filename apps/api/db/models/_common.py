from typing import Any

from sqlalchemy import ForeignKey, func, text
from sqlalchemy.orm import mapped_column

UUID_PK = {"primary_key": True, "server_default": text("gen_random_uuid()")}
NOW = {"server_default": func.now()}


def one_of(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def student_fk(**kw: Any):
    """student_id: defaults to the signed-in student, removed together with the student."""
    return mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), server_default=text("app_student_id()"), **kw
    )
