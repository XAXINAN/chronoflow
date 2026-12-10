from __future__ import annotations

import hashlib
from dataclasses import dataclass

import jwt
from fastapi import Depends, Header, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .config import settings
from .database import db_session


@dataclass(frozen=True)
class AuthenticatedUser:
    """Minimal Java-owned identity exposed to AI handlers."""
    id: int


def _token_version(payload: dict) -> int:
    """Read the Java `ver` claim; legacy tokens without it are version 0."""
    version = payload.get("ver", 0)
    if version is None:
        return 0
    if isinstance(version, bool) or not isinstance(version, int) or version < 0:
        raise ValueError("invalid token version")
    return version


def _max_user_token_version(db: Session, user_id: int) -> int:
    """Highest `uv:<userId>:<version>` marker for an account.

    Java stores account-level invalidation markers in the existing token
    revocation ledger, so this only reads `revoked_user_tokens.token_hash`
    (already granted to the restricted AI role). PostgreSQL uses
    `split_part(..., ':', 3)` like the Java mapper; SQLite tests use the same
    parsing rule in Python.
    """
    prefix = f"uv:{user_id}:%"
    marker = f"uv:{user_id}:"
    if db.get_bind().dialect.name == "postgresql":
        value = db.execute(text(
            "SELECT COALESCE(MAX(split_part(token_hash, ':', 3)::bigint), 0) "
            "FROM revoked_user_tokens WHERE token_hash LIKE :prefix"
        ), {"prefix": prefix}).scalar_one()
        return int(value or 0)
    versions: list[int] = []
    for token_hash in db.execute(text(
        "SELECT token_hash FROM revoked_user_tokens WHERE token_hash LIKE :prefix"
    ), {"prefix": prefix}).scalars():
        if isinstance(token_hash, str) and token_hash.startswith(marker):
            candidate = token_hash[len(marker):]
            if candidate.isdigit():
                versions.append(int(candidate))
    return max(versions, default=0)


def user_from_token(
    authorization: str | None = Header(default=None),
    db: Session = Depends(db_session),
) -> AuthenticatedUser:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing bearer token")
    try:
        token = authorization.split(" ", 1)[1]
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"], options={"require": ["exp", "sub"]})
        if payload.get("type") not in (None, "user"):
            raise ValueError("wrong token type")
        token_version = _token_version(payload)
        user_id = int(payload["sub"])
        if not -(1 << 63) <= user_id < (1 << 63):
            raise ValueError("user ID is outside the Java long range")
        user = db.execute(text("SELECT disabled FROM users WHERE id = :id"), {"id": user_id}).first()
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        revoked = db.execute(text(
            "SELECT 1 FROM revoked_user_tokens WHERE token_hash = :token_hash AND expires_at > CURRENT_TIMESTAMP"
        ), {"token_hash": token_hash}).first()
        if revoked:
            raise ValueError("revoked token")
    except (jwt.PyJWTError, ValueError, KeyError):
        raise HTTPException(401, "Invalid token")
    except SQLAlchemyError:
        raise HTTPException(503, "Authentication temporarily unavailable") from None
    if user is None:
        raise HTTPException(401, "User not found")
    if user.disabled:
        raise HTTPException(403, "Account disabled")
    try:
        # Java reports disabled before stale-version; keep the same precedence
        # and reuse the existing 503 policy for revocation-table failures.
        current_version = _max_user_token_version(db, user_id)
    except SQLAlchemyError:
        raise HTTPException(503, "Authentication temporarily unavailable") from None
    if token_version < current_version:
        raise HTTPException(401, "Invalid token")
    return AuthenticatedUser(id=user_id)
