"""Persistence operations for conversations, scoped to their owner."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import ChatConversation, ChatMessage


def find_owned(db: Session, conversation_id: int, user_id: int) -> ChatConversation | None:
    return db.scalar(select(ChatConversation).where(
        ChatConversation.id == conversation_id,
        ChatConversation.user_id == user_id,
    ))


def list_nonempty(db: Session, user_id: int) -> list[tuple[ChatConversation, int]]:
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
    ).all()
    return [(conversation, count) for conversation, count in rows]


def history(db: Session, conversation_id: int) -> list[ChatMessage]:
    return list(db.scalars(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.id)
    ).all())
