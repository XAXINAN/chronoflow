from __future__ import annotations

import logging
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool

from ..agent.provider import llm_provider
from ..agent.contracts import AgentRequest
from ..agent.runner import LangChainAgentRunner
from ..agent.streaming import ChatStreamingService, _sse
from ..services.chat_memory import ChatContextLimitReached
from ..config import settings
from ..dependencies import AuthenticatedUser, user_from_token
from ..services import chat as chat_service
from ..services import chat_lease
from ..schemas import ChatConversationOut, ChatInput, ChatMessageOut, ChatOutput

router = APIRouter()


class _LeasedStreamingResponse(StreamingResponse):
    def __init__(self, *args, lease, **kwargs):
        super().__init__(*args, **kwargs)
        self._lease = lease

    async def __call__(self, scope, receive, send):
        try:
            await super().__call__(scope, receive, send)
        finally:
            # Starlette does not close the body iterator when ``send`` fails.
            # Closing it here cancels the upstream model call/heartbeat loop
            # before the lease is released.
            aclose = getattr(self.body_iterator, "aclose", None)
            if aclose is not None:
                try:
                    await aclose()
                except BaseException:
                    pass
            if self._lease is not None:
                await run_in_threadpool(self._lease.close)


@lru_cache(maxsize=1)
def _agent_runner() -> LangChainAgentRunner:
    if not settings.dashscope_api_key:
        raise HTTPException(503, "AI 对话暂未配置")
    return LangChainAgentRunner(llm_provider())


@lru_cache(maxsize=1)
def _streaming_service() -> ChatStreamingService:
    return ChatStreamingService(_agent_runner())


@router.get("/ai/conversations", response_model=list[ChatConversationOut])
def list_conversations(
    limit: int = Query(default=settings.chat_conversation_page_limit, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    user: AuthenticatedUser = Depends(user_from_token),
):
    return chat_service.list_conversations(user.id, limit=limit, offset=offset)


@router.post("/ai/conversations", response_model=ChatConversationOut)
def create_conversation(user: AuthenticatedUser = Depends(user_from_token)):
    return chat_service.create_conversation(user.id)


@router.get("/ai/conversations/{conversation_id}/messages", response_model=list[ChatMessageOut])
def list_messages(
    conversation_id: int,
    limit: int = Query(default=settings.chat_message_page_limit, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    user: AuthenticatedUser = Depends(user_from_token),
):
    return chat_service.list_messages(user.id, conversation_id, limit=limit, offset=offset)


@router.delete("/ai/conversations/{conversation_id}")
def delete_conversation(conversation_id: int, user: AuthenticatedUser = Depends(user_from_token)):
    chat_service.delete_conversation(user.id, conversation_id)
    return {"ok": True}


@router.post("/ai/chat", response_model=ChatOutput)
async def chat(body: ChatInput, user: AuthenticatedUser = Depends(user_from_token)):
    if not settings.dashscope_api_key:
        raise HTTPException(503, "AI 对话暂未配置")
    lease = await run_in_threadpool(chat_lease.acquire, user.id, body.conversation_id)
    try:
        conversation_id, prepared, system_prompt, skills, prior_reply = await chat_service.prepare_chat(body, user, lease)
        if prior_reply is not None:
            return ChatOutput(reply=prior_reply)
        request = AgentRequest(
            messages=prepared.messages,
            system_prompt=prepared.system_prompt,
            skills=skills,
        )
        reply = await _agent_runner().invoke(request)
        if not reply.strip():
            raise ValueError("Qwen returned an empty response")
        await chat_service.save_reply(user.id, conversation_id, reply, system_prompt, lease)
        return ChatOutput(reply=reply)
    except ChatContextLimitReached:
        raise HTTPException(413, "上下文接近模型上限，请开启新会话后继续")
    except HTTPException:
        raise
    except Exception as exc:
        logging.error("AI chat request failed for user %s (%s)", user.id, type(exc).__name__)
        raise HTTPException(502, "纪灵暂时无法回复，请稍后再试") from exc
    finally:
        if lease is not None:
            await run_in_threadpool(lease.close)


@router.post("/ai/chat/stream")
async def chat_stream(body: ChatInput, user: AuthenticatedUser = Depends(user_from_token)):
    if not settings.dashscope_api_key:
        raise HTTPException(503, "AI 对话暂未配置")
    lease = await run_in_threadpool(chat_lease.acquire, user.id, body.conversation_id)
    try:
        conversation_id, prepared, system_prompt, skills, prior_reply = await chat_service.prepare_chat(body, user, lease)
        if prior_reply is not None:
            if lease is not None:
                await run_in_threadpool(lease.close)
            async def replay():
                yield _sse("content.delta", {"delta": prior_reply, "sequence": 1})
                yield _sse("complete", {})
            return StreamingResponse(replay(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"})
    except BaseException as exc:
        if lease is not None:
            await run_in_threadpool(lease.close)
        if isinstance(exc, ChatContextLimitReached):
            raise HTTPException(413, "上下文接近模型上限，请开启新会话后继续") from exc
        raise

    async def events():
        stream = _streaming_service().stream_message(
            user_id=user.id,
            conversation_id=conversation_id,
            messages=prepared.messages,
            system_prompt=prepared.system_prompt,
            memory_system_prompt=system_prompt,
            skills=skills,
            memory_compacted=prepared.compacted,
            lease=lease,
        )
        try:
            async for event in stream:
                yield event
        finally:
            aclose = getattr(stream, "aclose", None)
            if aclose is not None:
                try:
                    await aclose()
                except BaseException:
                    pass
            if lease is not None:
                await run_in_threadpool(lease.close)

    return _LeasedStreamingResponse(
        events(),
        lease=lease,
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no"},
    )
