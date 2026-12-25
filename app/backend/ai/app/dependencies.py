from __future__ import annotations

import hashlib
from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .config import settings
from .database import db_session
from .repositories.identity import IdentityRepository


class ApiAuthError(HTTPException):
    """Authentication failure carrying a stable machine-readable ``code``.

    Mirrors the Java ``ErrorResponseWriter`` envelope ``{"detail": ..., "code": ...}``.
    The ``code`` is omitted for the 503 database-unavailable response so clients keep
    a still-valid local session (TR-AUTH-04).
    """

    def __init__(self, status_code: int, detail: str, code: str | None = None):
        super().__init__(status_code=status_code, detail=detail)
        self.code = code


class SessionInvalidError(ApiAuthError):
    def __init__(self):
        super().__init__(401, "Session invalid", "session_invalid")


async def auth_error_handler(_request, exception: ApiAuthError) -> JSONResponse:
    content: dict[str, str] = {"detail": exception.detail}
    if exception.code:
        content["code"] = exception.code
    return JSONResponse(status_code=exception.status_code, content=content)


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


bearer_scheme = HTTPBearer(auto_error=False, bearerFormat="JWT")


def authenticate_token(token: str, db: Session) -> AuthenticatedUser:
    repository = IdentityRepository(db)
    try:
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
        raise ApiAuthError(401, "Invalid token", "unauthenticated") from None
    except SQLAlchemyError:
        raise ApiAuthError(503, "Authentication temporarily unavailable") from None
    if user is None:
        # Java reports an unknown user through the same "Invalid token" envelope so
        # an attacker cannot distinguish a missing account from a bad token.
        raise ApiAuthError(401, "Invalid token", "unauthenticated")
    if user.disabled:
        raise ApiAuthError(403, "Account disabled", "account_disabled")
    try:
        # Java reports disabled before stale-version; keep the same precedence
        # and reuse the existing 503 policy for identity-table failures.
        current_version = repository.user_token_version(user_id)
    except SQLAlchemyError:
        raise ApiAuthError(503, "Authentication temporarily unavailable") from None
    if token_version < current_version:
        raise SessionInvalidError()
    return AuthenticatedUser(id=user_id)


def user_from_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(db_session),
) -> AuthenticatedUser:
    if credentials is None:
        raise ApiAuthError(401, "Missing bearer token", "unauthenticated")
    return authenticate_token(credentials.credentials, db)
