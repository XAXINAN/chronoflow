from __future__ import annotations

import hashlib
from dataclasses import dataclass

import jwt
from fastapi import Depends, Header, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from .config import settings
from .database import db_session


@dataclass(frozen=True)
class AuthenticatedUser:
    """Minimal Java-owned identity exposed to AI handlers."""
    id: int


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
        user_id = int(payload["sub"])
        user = db.execute(text("SELECT disabled FROM users WHERE id = :id"), {"id": user_id}).first()
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        revoked = db.execute(text(
            "SELECT 1 FROM revoked_user_tokens WHERE token_hash = :token_hash AND expires_at > CURRENT_TIMESTAMP"
        ), {"token_hash": token_hash}).first()
        if revoked:
            raise ValueError("revoked token")
    except (jwt.PyJWTError, ValueError, KeyError):
        raise HTTPException(401, "Invalid token")
    if user is None:
        raise HTTPException(401, "User not found")
    if user.disabled:
        raise HTTPException(403, "Account disabled")
    return AuthenticatedUser(id=user_id)
