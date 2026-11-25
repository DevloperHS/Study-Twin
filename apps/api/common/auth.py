"""Sign-in check. The student id comes ONLY from the verified token, never from the request body.

Supabase Auth issues the JWT. We verify it with SUPABASE_JWT_SECRET (HS256). There is no bypass flag.
The token's `sub` is the Supabase user id; `db.session.ensure_student` maps it to our student id.
"""

from __future__ import annotations

import os
import uuid
from functools import lru_cache

import jwt
from fastapi import Depends, Request
from sqlalchemy import Engine

from common.errors import ApiError
from db.session import create_app_engine, ensure_student


@lru_cache
def get_engine() -> Engine:
    return create_app_engine()


def verify_token(token: str, secret: str | None = None) -> str:
    """Return the Supabase user id (`sub`) or raise ApiError 401."""
    secret = secret or os.environ.get("SUPABASE_JWT_SECRET", "")
    if not secret:
        raise ApiError(500, "auth_not_configured", "Sign-in is not configured on the server.")
    try:
        claims = jwt.decode(token, secret, algorithms=["HS256"], audience="authenticated",
                            options={"require": ["exp", "sub"]})
    except jwt.PyJWTError:
        raise ApiError(401, "invalid_token", "Your sign-in is not valid. Please sign in again.") from None
    return str(claims["sub"])


def _bearer(request: Request) -> str:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise ApiError(401, "missing_token", "Sign in to continue.")
    return token


def current_student_id(request: Request, engine: Engine = Depends(get_engine)) -> uuid.UUID:
    """FastAPI dependency: the signed-in student's id, created on first sign-in."""
    return ensure_student(engine, verify_token(_bearer(request)))
