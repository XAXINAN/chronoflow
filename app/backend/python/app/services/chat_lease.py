"""Exclude concurrent generation within a conversation across service workers."""
from __future__ import annotations

from hashlib import sha256
import logging
from threading import Lock
from weakref import WeakValueDictionary

from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from ..config import settings
from ..database import SessionLocal, engine
from .chat import owned_conversation

# Advisory locks are session-scoped: use a dedicated non-pooled connection so
# long model calls cannot exhaust the application session pool or leak locks.
_lease_engine = create_engine(settings.database_url, poolclass=NullPool) if engine.dialect.name == "postgresql" else None
_guard = Lock()
_local_locks: WeakValueDictionary[int, Lock] = WeakValueDictionary()
logger = logging.getLogger(__name__)


class ConversationLease:
    def __init__(self, release, connection=None, backend_pid=None):
        self._release = release
        self._connection = connection
        self._backend_pid = backend_pid

    def session(self):
        if self._release is None:
            raise RuntimeError("Conversation lease is closed")
        if self._connection is None:
            return SessionLocal()
        # A connection that reconnects is a different PostgreSQL session and
        # no longer owns the advisory lock. Never write through that session.
        if self._connection.invalidated:
            raise RuntimeError("Conversation lease connection was lost")
        pid = self._connection.execute(text("SELECT pg_backend_pid()")).scalar_one()
        self._connection.commit()
        if pid != self._backend_pid:
            raise RuntimeError("Conversation lease connection changed")
        return Session(bind=self._connection, expire_on_commit=False)

    def close(self):
        if self._release is not None:
            release, self._release = self._release, None
            release()


def acquire(user_id: int, conversation_id: int | None) -> ConversationLease | None:
    if conversation_id is None:
        # A request without an ID creates its own new conversation.
        return None
    with SessionLocal() as db:
        owned_conversation(db, conversation_id, user_id)
    if _lease_engine is None:
        # SQLite is used for local tests; production uses PostgreSQL above.
        with _guard:
            lock = _local_locks.get(conversation_id)
            if lock is None:
                lock = Lock()
                _local_locks[conversation_id] = lock
            if not lock.acquire(blocking=False):
                raise HTTPException(409, "该会话正在回复，请稍后重试")
        return ConversationLease(lock.release)

    key = int.from_bytes(sha256(f"chronoflow:chat:{conversation_id}".encode()).digest()[:8], "big", signed=True)
    connection = _lease_engine.connect()
    try:
        acquired, backend_pid = connection.execute(
            text("SELECT pg_try_advisory_lock(:key), pg_backend_pid()"), {"key": key}
        ).one()
        if not acquired:
            connection.close()
            raise HTTPException(409, "该会话正在回复，请稍后重试")
        # Session advisory locks survive commit.  End SQLAlchemy's implicit
        # transaction so idle-in-transaction timeouts cannot drop the lease
        # while the model is generating a long response.
        connection.commit()
    except BaseException:
        connection.close()
        raise

    def release():
        try:
            if not connection.invalidated:
                connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": key})
        except Exception as exc:
            # NullPool closes the underlying connection, releasing any server
            # lock even if an explicit unlock cannot be sent.
            logger.warning("Could not explicitly release conversation lease (%s)", type(exc).__name__)
        finally:
            connection.close()

    return ConversationLease(release, connection, backend_pid)
