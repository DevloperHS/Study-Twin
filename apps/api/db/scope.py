"""The in-code lock: every student query goes through `scoped()`."""

import uuid
from typing import TypeVar

from sqlalchemy.sql import Delete, Select, Update

from db.models import Student

S = TypeVar("S", Select, Update, Delete)


def owner_column(model: type):
    """The column that ties a row to its student: `students.id` itself, else `student_id`."""
    if model is Student:
        return Student.id
    column = getattr(model, "student_id", None)
    if column is None:
        raise TypeError(f"{model.__name__} is not a student-owned table")
    return column


def scoped(stmt: S, model: type, student_id: uuid.UUID) -> S:
    """Restrict a select, update or delete on `model` to one student's rows."""
    if not isinstance(student_id, uuid.UUID):
        raise TypeError("student_id must be a uuid.UUID taken from the verified token, not request input")
    return stmt.where(owner_column(model) == student_id)
