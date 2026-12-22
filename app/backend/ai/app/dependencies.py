from __future__ import annotations

import hashlib
from dataclasses import dataclass

import jwt
from fastapi import Depends, Header, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .config import settings
from .database import db_session
from .repositories.identity import IdentityRepository


class SessionInvalidError(HTTPException):
    def __init__(self):
        super().__init__(status_code=401, detail="Invalid token")


async def session_invalid_handler(_request, _exception):
    return JSONResponse(status_code=401, content={"detail": "Invalid token", "code": "session_invalid"})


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


def user_from_token(
    authorization: str | None = Header(default=None),
    db: Session = Depends(db_session),
) -> AuthenticatedUser:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing bearer token")
    repository = IdentityRepository(db)
    try:
        token = authorization.split(" ", 1)[1]
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"], options={"require": ["exp", "sub"]})
        if payload.get("type") not in (None, "user"):
            raise ValueError("wrong token type")
        token_version = _token_version(payload)
        user_id = int(payload["sub"])
        if not -(1 << 63) <= user_id < (1 << 63):
            raise ValueError("user ID is outside the Java long range")
        user = repository.user_status(user_id)
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        if repository.is_token_revoked(token_hash):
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
        # and reuse the existing 503 policy for identity-table failures.
        current_version = repository.user_token_version(user_id)
    except SQLAlchemyError:
        raise HTTPException(503, "Authentication temporarily unavailable") from None
    if token_version < current_version:
        raise SessionInvalidError()
    return AuthenticatedUser(id=user_id)
