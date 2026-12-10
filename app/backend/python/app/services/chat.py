"""Conversation business operations shared by HTTP and streaming flows."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from fastapi import HTTPException
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..agent.configuration import build_agent_prompt
from .chat_memory import (
    CompactionWork,
    PreparedChatContext,
    apply_compaction,
    plan_message,
    refresh_usage,
    summarize_compaction,
    system_prompt_with_memory,
    usage_percent,
)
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


def conversation_history(
    db: Session,
    conversation_id: int,
    *,
    limit: int | None = None,
    offset: int = 0,
) -> list[ChatMessage]:
    return repository.history(db, conversation_id, limit=limit, offset=offset)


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
    if conversation.title == "新对话":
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
    context_limit = settings.chat_history_context_limit
    history = repository.history(
        db,
        conversation.id,
        offset=conversation.compacted_message_count,
        limit=context_limit + 1,
    )
    uncompressed_count = repository.message_count(db, conversation.id) - conversation.compacted_message_count
    force_compaction = uncompressed_count > context_limit
    if force_compaction:
        # Safety valve: process the oldest uncompressed window and compact it
        # instead of loading an unbounded history. Normal conversations compact
        # long before this cap.
        history = history[:context_limit]
    existing = False
    reply = None
    if body.request_id:
        requested = repository.find_request_message(db, conversation.id, body.request_id)
        if requested is not None:
            if requested.content != message:
                raise HTTPException(409, "请求标识已用于其他消息")
            assistant = repository.message_after(db, conversation.id, requested.id)
            reply = assistant.content if assistant is not None and assistant.role == "assistant" else None
            if reply is None:
                if repository.last_message_id(db, conversation.id) != requested.id:
                    raise HTTPException(409, "会话已更新，请重新发送消息")
                history = [item for item in history if item.id < requested.id]
            existing = True
    system_prompt, skills = build_agent_prompt()
    return conversation, message, history, system_prompt, skills, existing, reply, force_compaction


@dataclass(frozen=True)
class ChatPreparation:
    conversation_id: int
    prepared: PreparedChatContext | None
    system_prompt: str
    skills: tuple
    prior_reply: str | None
    compaction: CompactionWork | None
    existing: bool
    expected_compacted_count: int
    request_id: str | None


def _prepare_chat_read(body: ChatInput, user: AuthenticatedUser, lease=None) -> ChatPreparation:
    """Load and commit all bounded DB state for a turn inside a worker thread."""
    with (lease.session() if lease is not None else SessionLocal()) as db:
        conversation, message, history, system_prompt, skills, existing, prior_reply, force_compaction = _prepare_request(db, body, user)
        conversation_id = conversation.id
        expected_compacted_count = conversation.compacted_message_count
        if prior_reply is not None:
            return ChatPreparation(conversation_id, None, system_prompt, skills, prior_reply, None,
                                   existing, expected_compacted_count, body.request_id)
        plan = plan_message(conversation, history, message, system_prompt, force_compaction=force_compaction)
        if plan.compaction is not None:
            return ChatPreparation(conversation_id, None, system_prompt, skills, None, plan.compaction,
                                   existing, expected_compacted_count, body.request_id)
        conversation.context_tokens = plan.tokens
        db.commit()
        if not existing:
            _save_user_message(db, conversation, message, body.request_id)
        prepared = PreparedChatContext(
            messages=plan.messages,
            system_prompt=system_prompt_with_memory(system_prompt, conversation.memory_summary),
            compacted=False,
        )
        return ChatPreparation(conversation_id, prepared, system_prompt, skills, None, None,
                               existing, expected_compacted_count, body.request_id)


def _finish_chat(
    load: ChatPreparation,
    summary: str,
    user: AuthenticatedUser,
    lease=None,
) -> PreparedChatContext:
    """Persist a completed compaction and the user message inside a worker thread."""
    if load.compaction is None:
        raise RuntimeError("Compaction result was not prepared")
    with (lease.session() if lease is not None else SessionLocal()) as db:
        conversation = owned_conversation(db, load.conversation_id, user.id)
        if conversation.compacted_message_count != load.expected_compacted_count:
            raise HTTPException(409, "会话已更新，请重新发送消息")
        prepared = apply_compaction(conversation, load.compaction, summary)
        db.commit()
        if not load.existing:
            _save_user_message(db, conversation, load.compaction.message, load.request_id)
        return prepared



def list_conversations(
    user_id: int,
    *,
    limit: int = 100,
    offset: int = 0,
) -> list[ChatConversationOut]:
    with SessionLocal() as db:
        return [
            conversation_out(item, count)
            for item, count in repository.list_nonempty(db, user_id, limit=limit, offset=offset)
        ]


def create_conversation(user_id: int) -> ChatConversationOut:
    with SessionLocal() as db:
        conversation = ChatConversation(user_id=user_id)
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        return conversation_out(conversation, 0)


def list_messages(
    user_id: int,
    conversation_id: int,
    *,
    limit: int | None = None,
    offset: int = 0,
) -> list[ChatMessageOut]:
    with SessionLocal() as db:
        conversation = owned_conversation(db, conversation_id, user_id)
        return [ChatMessageOut(id=item.id, role=item.role, content=item.content,
                               metadata=item.message_metadata, created_at=item.created_at)
                for item in conversation_history(db, conversation.id, limit=limit, offset=offset)]


def delete_conversation(user_id: int, conversation_id: int) -> None:
    with SessionLocal() as db:
        db.delete(owned_conversation(db, conversation_id, user_id))
        db.commit()


async def prepare_chat(body: ChatInput, user: AuthenticatedUser, lease=None):
    loaded = await run_in_threadpool(_prepare_chat_read, body, user, lease)
    if loaded.prepared is not None or loaded.prior_reply is not None:
        return loaded.conversation_id, loaded.prepared, loaded.system_prompt, loaded.skills, loaded.prior_reply
    if loaded.compaction is None:
        raise RuntimeError("Chat preparation produced no result")
    # Only the compaction model call runs on the event loop; the surrounding DB
    # units are executed in worker threads with their own short-lived sessions.
    summary = await summarize_compaction(loaded.compaction)
    prepared = await run_in_threadpool(_finish_chat, loaded, summary, user, lease)
    return loaded.conversation_id, prepared, loaded.system_prompt, loaded.skills, None


def _bounded_history(db: Session, conversation: ChatConversation) -> list[ChatMessage]:
    return conversation_history(
        db,
        conversation.id,
        offset=conversation.compacted_message_count,
        limit=settings.chat_history_context_limit,
    )


def _save_reply_sync(user_id: int, conversation_id: int, reply: str, system_prompt: str, lease=None) -> None:
    with (lease.session() if lease is not None else SessionLocal()) as db:
        conversation = owned_conversation(db, conversation_id, user_id)
        _save_assistant_message(db, conversation, reply)
        refresh_usage(db, conversation, _bounded_history(db, conversation), system_prompt)


async def save_reply(user_id: int, conversation_id: int, reply: str, system_prompt: str, lease=None) -> None:
    await run_in_threadpool(_save_reply_sync, user_id, conversation_id, reply, system_prompt, lease)


def _save_stream_reply_sync(user_id: int, conversation_id: int, content: str, reasoning: list[str],
                            tool_call_ids: list[str], system_prompt: str, lease=None) -> dict:
    with (lease.session() if lease is not None else SessionLocal()) as db:
        conversation = owned_conversation(db, conversation_id, user_id)
        assistant = ChatMessage(conversation_id=conversation.id, role="assistant", content=content,
                                message_metadata={"reasoning": reasoning, "toolCallIds": tool_call_ids})
        db.add(assistant)
        conversation.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(assistant)
        refresh_usage(db, conversation, _bounded_history(db, conversation), system_prompt)
        return {
            "result": {
                "session": {
                    "id": conversation.id, "title": conversation.title, "updatedAt": conversation.updated_at.isoformat(),
                    "messageCount": repository.message_count(db, conversation.id),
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


async def save_stream_reply(user_id: int, conversation_id: int, content: str, reasoning: list[str],
                            tool_call_ids: list[str], system_prompt: str, lease=None) -> dict:
    return await run_in_threadpool(
        _save_stream_reply_sync, user_id, conversation_id, content, reasoning, tool_call_ids, system_prompt, lease
    )
