from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class User(Base):
    """Minimal Java-owned identity projection used for token checks only."""
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    disabled: Mapped[bool] = mapped_column(default=False)


class RevokedUserToken(Base):
    __tablename__ = "revoked_user_tokens"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
