from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import text
from sqlalchemy.orm import Session


@dataclass(frozen=True)
class UserStatus:
    disabled: bool


class IdentityRepository:
    """Read-only views of Java-owned identity data used by token validation."""

    def __init__(self, db: Session):
        self._db = db

    def user_status(self, user_id: int) -> UserStatus | None:
        row = self._db.execute(text("SELECT disabled FROM users WHERE id = :id"), {"id": user_id}).first()
        if row is None:
            return None
        return UserStatus(disabled=bool(row.disabled))

    def is_token_revoked(self, token_hash: str) -> bool:
        row = self._db.execute(text(
            "SELECT 1 FROM revoked_user_tokens WHERE token_hash = :token_hash AND expires_at > CURRENT_TIMESTAMP"
        ), {"token_hash": token_hash}).first()
        return row is not None

    def user_token_version(self, user_id: int) -> int:
        version = self._db.execute(text(
            "SELECT COALESCE((SELECT version FROM user_token_versions WHERE user_id = :id), 0)"
        ), {"id": user_id}).scalar_one()
        return int(version or 0)
