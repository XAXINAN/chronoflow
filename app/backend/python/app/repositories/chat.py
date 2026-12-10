"""Persistence operations for conversations, scoped to their owner."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import ChatConversation, ChatMessage


def find_owned(db: Session, conversation_id: int, user_id: int) -> ChatConversation | None:
    return db.scalar(select(ChatConversation).where(
        ChatConversation.id == conversation_id,
        ChatConversation.user_id == user_id,
    ))


def list_nonempty(
    db: Session,
    user_id: int,
    *,
    limit: int = 100,
    offset: int = 0,
) -> list[tuple[ChatConversation, int]]:
    """Return a stable page of non-empty conversations, newest first.

    ``updated_at`` and ``id`` form the ordering key so pages cannot repeat or
    skip rows when several conversations share a timestamp.
    """
    message_count = (
        select(func.count(ChatMessage.id))
        .where(ChatMessage.conversation_id == ChatConversation.id)
        .correlate(ChatConversation)
        .scalar_subquery()
    )
    rows = db.execute(
        select(ChatConversation, message_count)
        .where(ChatConversation.user_id == user_id)
        .where(ChatConversation.messages.any())
        .order_by(ChatConversation.updated_at.desc(), ChatConversation.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return [(conversation, count) for conversation, count in rows]


def history(
    db: Session,
    conversation_id: int,
    *,
    limit: int | None = None,
    offset: int = 0,
) -> list[ChatMessage]:
    """Return conversation messages in id order.

    ``limit=None`` keeps the legacy unbounded behaviour for internal callers
    that explicitly need every row; HTTP and streaming paths always pass a
    bound (see ``chat_history_context_limit``).
    """
    statement = (
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.id)
        .offset(offset)
    )
    if limit is not None:
        statement = statement.limit(limit)
    return list(db.scalars(statement).all())


def message_count(db: Session, conversation_id: int) -> int:
    return int(db.scalar(
        select(func.count(ChatMessage.id)).where(ChatMessage.conversation_id == conversation_id)
    ) or 0)


def find_request_message(db: Session, conversation_id: int, request_id: str) -> ChatMessage | None:
    """Find the user message created for a client request id.

    The targeted lookup avoids scanning the whole conversation when a client
    retries a request whose turn is older than the bounded context window.
    """
    return db.scalar(
        select(ChatMessage)
        .where(
            ChatMessage.conversation_id == conversation_id,
            ChatMessage.role == "user",
            ChatMessage.message_metadata["request_id"].as_string() == request_id,
        )
        .order_by(ChatMessage.id.desc())
        .limit(1)
    )


def message_after(db: Session, conversation_id: int, message_id: int) -> ChatMessage | None:
    return db.scalar(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation_id, ChatMessage.id > message_id)
        .order_by(ChatMessage.id)
        .limit(1)
    )


def last_message_id(db: Session, conversation_id: int) -> int | None:
    return db.scalar(
        select(ChatMessage.id)
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.id.desc())
        .limit(1)
    )
