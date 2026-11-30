"""Sign-in check. The student id comes ONLY from the verified token, never from the request body.

Supabase Auth issues the JWT. Projects with the older shared secret sign with HS256: verified with SUPABASE_JWT_SECRET.
Projects with signing keys sign with ES256/RS256: verified against the project's published keys (SUPABASE_JWKS_URL, or
SUPABASE_URL + /auth/v1/.well-known/jwks.json). There is no bypass flag.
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


def _jwks_url() -> str:
    """Where Supabase publishes its public signing keys: SUPABASE_JWKS_URL, else derived from SUPABASE_URL."""
    explicit = os.environ.get("SUPABASE_JWKS_URL", "").strip()
    if explicit:
        return explicit
    base = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    return f"{base}/auth/v1/.well-known/jwks.json" if base else ""


@lru_cache
def _jwks_client(url: str) -> jwt.PyJWKClient:
    # Keys are cached for 5 minutes, so signing-key rotation is picked up without a restart.
    return jwt.PyJWKClient(url, cache_keys=True, lifespan=300, timeout=5)


def _claims(token: str, secret: str | None) -> dict:
    """Verify the signature and the standard claims. The key comes from the token's own algorithm, never the other way:
    HS256 only with the shared secret, ES256/RS256 only with a key from the project's published key set."""
    alg = jwt.get_unverified_header(token).get("alg")
    options = {"require": ["exp", "sub"]}
    if alg == "HS256":
        secret = secret or os.environ.get("SUPABASE_JWT_SECRET", "")
        if not secret:
            raise ApiError(500, "auth_not_configured", "Sign-in is not configured on the server.")
        return jwt.decode(token, secret, algorithms=["HS256"], audience="authenticated", options=options)
    if alg in ("ES256", "RS256"):
        url = _jwks_url()
        if not url:
            raise ApiError(500, "auth_not_configured", "Sign-in is not configured on the server.")
        try:
            key = _jwks_client(url).get_signing_key_from_jwt(token).key
        except jwt.PyJWKClientConnectionError:
            raise ApiError(503, "auth_unavailable", "Sign-in could not be checked right now. Please try again.") from None
        return jwt.decode(token, key, algorithms=[alg], audience="authenticated", options=options)
    raise jwt.InvalidAlgorithmError("unsupported signing algorithm")


def verify_token(token: str, secret: str | None = None) -> str:
    """Return the Supabase user id (`sub`) or raise ApiError 401."""
    try:
        return str(_claims(token, secret)["sub"])
    except jwt.PyJWTError:
        raise ApiError(401, "invalid_token", "Your sign-in is not valid. Please sign in again.") from None


def _bearer(request: Request) -> str:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise ApiError(401, "missing_token", "Sign in to continue.")
    return token


def current_student_id(request: Request, engine: Engine = Depends(get_engine)) -> uuid.UUID:
    """FastAPI dependency: the signed-in student's id, created on first sign-in."""
    return ensure_student(engine, verify_token(_bearer(request)))
