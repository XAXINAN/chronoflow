"""Conversation business operations shared by HTTP and streaming flows."""
from __future__ import annotations

from datetime import datetime, timezone
from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..agent.configuration import build_agent_prompt
from .chat_memory import prepare_message, refresh_usage, usage_percent
from ..config import settings
from ..database import SessionLocal
from ..dependencies import AuthenticatedUser
from ..models import ChatConversation, ChatMessage
from ..repositories import chat as repository
from ..schemas import ChatConversationOut, ChatInput, ChatMessageOut

def owned_conversation(db: Session, conversation_id: int, user_id: int) -> ChatConversation:
    conversation = repository.find_owned(db, conversation_id, user_id)
    if conversation is None:
        raise HTTPException(404, "会话不存在")
    return conversation


def ensure_conversation(db: Session, conversation_id: int | None, user_id: int, first_message: str) -> ChatConversation:
    if conversation_id is not None:
        return owned_conversation(db, conversation_id, user_id)
    conversation = ChatConversation(user_id=user_id, title=first_message[:40])
    db.add(conversation)
    db.flush()
    return conversation


def conversation_history(db: Session, conversation_id: int) -> list[ChatMessage]:
    return repository.history(db, conversation_id)


def conversation_out(conversation: ChatConversation, message_count: int) -> ChatConversationOut:
    return ChatConversationOut(
        id=conversation.id,
        title=conversation.title,
        updated_at=conversation.updated_at,
        message_count=message_count,
        context_tokens=conversation.context_tokens,
        context_window_tokens=settings.qwen_context_window_tokens,
        context_usage_percent=usage_percent(conversation.context_tokens),
        compacted_message_count=conversation.compacted_message_count,
        last_compacted_at=conversation.last_compacted_at,
    )


def _save_user_message(db: Session, conversation: ChatConversation, message: str, request_id: str | None = None) -> None:
    if conversation.title == "新对话" and not conversation.messages:
        conversation.title = message[:40]
    db.add(ChatMessage(conversation_id=conversation.id, role="user", content=message, message_metadata={"request_id": request_id} if request_id else {}))
    conversation.updated_at = datetime.now(timezone.utc)
    db.commit()


def _save_assistant_message(db: Session, conversation: ChatConversation, reply: str) -> None:
    db.add(ChatMessage(conversation_id=conversation.id, role="assistant", content=reply))
    conversation.updated_at = datetime.now(timezone.utc)
    db.commit()


def _prepare_request(db: Session, body: ChatInput, user: AuthenticatedUser):
    message = body.message.strip()
    if not message:
        raise HTTPException(400, "请输入消息")
    conversation = ensure_conversation(db, body.conversation_id, user.id, message)
    history = conversation_history(db, conversation.id)
    existing = next((i for i, item in enumerate(history) if body.request_id and item.role == "user" and (item.message_metadata or {}).get("request_id") == body.request_id), None)
    if existing is not None and history[existing].content != message:
        raise HTTPException(409, "请求标识已用于其他消息")
    reply = history[existing + 1].content if existing is not None and existing + 1 < len(history) and history[existing + 1].role == "assistant" else None
    if existing is not None and reply is None:
        if existing != len(history) - 1:
            raise HTTPException(409, "会话已更新，请重新发送消息")
        history = history[:existing]
    system_prompt, skills = build_agent_prompt()
    return conversation, message, history, system_prompt, skills, existing is not None, reply



def list_conversations(user_id: int) -> list[ChatConversationOut]:
    with SessionLocal() as db:
        return [conversation_out(item, count) for item, count in repository.list_nonempty(db, user_id)]


def create_conversation(user_id: int) -> ChatConversationOut:
    with SessionLocal() as db:
        conversation = ChatConversation(user_id=user_id)
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        return conversation_out(conversation, 0)


def list_messages(user_id: int, conversation_id: int) -> list[ChatMessageOut]:
    with SessionLocal() as db:
        conversation = owned_conversation(db, conversation_id, user_id)
        return [ChatMessageOut(id=item.id, role=item.role, content=item.content,
                               metadata=item.message_metadata, created_at=item.created_at)
                for item in conversation_history(db, conversation.id)]


def delete_conversation(user_id: int, conversation_id: int) -> None:
    with SessionLocal() as db:
        db.delete(owned_conversation(db, conversation_id, user_id))
        db.commit()


async def prepare_chat(body: ChatInput, user: AuthenticatedUser, lease=None):
    with (lease.session() if lease is not None else SessionLocal()) as db:
        conversation, message, history, system_prompt, skills, existing, prior_reply = _prepare_request(db, body, user)
        if prior_reply is not None:
            return None, None, None, None, prior_reply
        prepared = await prepare_message(db, conversation, history, message, system_prompt)
        conversation_id = conversation.id
        if not existing:
            _save_user_message(db, conversation, message, body.request_id)
        return conversation_id, prepared, system_prompt, skills, None


async def save_reply(user_id: int, conversation_id: int, reply: str, system_prompt: str, lease=None) -> None:
    with (lease.session() if lease is not None else SessionLocal()) as db:
        conversation = owned_conversation(db, conversation_id, user_id)
        _save_assistant_message(db, conversation, reply)
        await refresh_usage(db, conversation, conversation_history(db, conversation_id), system_prompt)


async def save_stream_reply(user_id: int, conversation_id: int, content: str, reasoning: list[str],
                            tool_call_ids: list[str], system_prompt: str, lease=None) -> dict:
    with (lease.session() if lease is not None else SessionLocal()) as db:
        conversation = owned_conversation(db, conversation_id, user_id)
        assistant = ChatMessage(conversation_id=conversation.id, role="assistant", content=content,
                                message_metadata={"reasoning": reasoning, "toolCallIds": tool_call_ids})
        db.add(assistant)
        conversation.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(assistant)
        await refresh_usage(db, conversation, conversation_history(db, conversation_id), system_prompt)
        return {
            "result": {
                "session": {
                    "id": conversation.id, "title": conversation.title, "updatedAt": conversation.updated_at.isoformat(),
                    "messageCount": len(conversation.messages),
                    "memory": {
                        "contextTokens": conversation.context_tokens,
                        "contextWindowTokens": settings.qwen_context_window_tokens,
                        "contextUsagePercent": usage_percent(conversation.context_tokens),
                        "compactedMessageCount": conversation.compacted_message_count,
                        "lastCompactedAt": conversation.last_compacted_at.isoformat() if conversation.last_compacted_at else None,
                    },
                },
                "message": {
                    "id": assistant.id, "role": assistant.role, "content": assistant.content,
                    "metadata": assistant.message_metadata, "createdAt": assistant.created_at.isoformat(),
                },
            }
        }
