from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import uuid4

from starlette.concurrency import run_in_threadpool

from ..config import settings
from ..services import agent_audit, chat as chat_service
from .configuration import SelectedSkill
from .contracts import (
    AgentRequest,
    ContentDelta,
    ReasoningDelta,
    StreamingAgent,
    ToolCallEvent,
)

logger = logging.getLogger(__name__)

SSE_HEARTBEAT = ": heartbeat\n\n"


class StreamBudgetExceeded(RuntimeError):
    """A single response exceeded the configured tool-call budget."""


@dataclass(frozen=True)
class StreamBudget:
    max_content_chars: int
    max_reasoning_chars: int
    max_tool_calls: int
    max_tool_payload_bytes: int

    @classmethod
    def from_settings(cls) -> StreamBudget:
        return cls(
            max_content_chars=settings.agent_stream_max_content_chars,
            max_reasoning_chars=settings.agent_stream_max_reasoning_chars,
            max_tool_calls=settings.agent_stream_max_tool_calls,
            max_tool_payload_bytes=settings.agent_stream_max_tool_payload_bytes,
        )


class ChatStreamingService:
    def __init__(self, agent_runner: StreamingAgent) -> None:
        self._agent_runner = agent_runner

    async def stream_message(
        self,
        *,
        user_id: int,
        conversation_id: int,
        messages: Sequence[dict[str, object]],
        system_prompt: str,
        memory_system_prompt: str,
        skills: Sequence[SelectedSkill],
        memory_compacted: bool = False,
        lease=None,
    ) -> AsyncIterator[str]:
        if memory_compacted:
            yield _sse("memory.compacted", {"message": "纪灵已自动整理较早的对话记忆。为获得更连贯的交流体验，建议你重新开启一个会话。"})
        request = AgentRequest(messages, system_prompt, skills)
        budget = StreamBudget.from_settings()
        reply: list[str] = []
        reasoning: list[str] = []
        tool_call_ids: list[str] = []
        content_chars = reasoning_chars = 0
        content_truncated = reasoning_truncated = False
        events = _with_heartbeat(
            self._agent_runner.stream(request), settings.agent_stream_heartbeat_seconds
        )
        try:
            async for event in events:
                if isinstance(event, str):
                    yield event
                    continue
                if isinstance(event, ContentDelta):
                    if content_truncated or not event.delta:
                        continue
                    room = budget.max_content_chars - content_chars
                    delta = event.delta
                    if room <= 0:
                        content_truncated = True
                        yield _sse("budget.limit", {"kind": "content", "limit": budget.max_content_chars})
                        continue
                    if len(delta) > room:
                        delta = delta[:room]
                        content_truncated = True
                    reply.append(delta)
                    content_chars += len(delta)
                    yield _sse("content.delta", {"delta": delta, "sequence": len(reply)})
                    if content_truncated:
                        yield _sse("budget.limit", {"kind": "content", "limit": budget.max_content_chars})
                elif isinstance(event, ReasoningDelta):
                    if reasoning_truncated or not event.delta:
                        continue
                    room = budget.max_reasoning_chars - reasoning_chars
                    delta = event.delta
                    if room <= 0:
                        reasoning_truncated = True
                        yield _sse("budget.limit", {"kind": "reasoning", "limit": budget.max_reasoning_chars})
                        continue
                    if len(delta) > room:
                        delta = delta[:room]
                        reasoning_truncated = True
                    reasoning.append(delta)
                    reasoning_chars += len(delta)
                    yield _sse("reasoning.delta", {"delta": delta, "sequence": len(reasoning)})
                    if reasoning_truncated:
                        yield _sse("budget.limit", {"kind": "reasoning", "limit": budget.max_reasoning_chars})
                elif isinstance(event, ToolCallEvent):
                    if event.id not in tool_call_ids and len(tool_call_ids) >= budget.max_tool_calls:
                        raise StreamBudgetExceeded
                    bounded = ToolCallEvent(
                        event.id,
                        event.name,
                        event.status,
                        agent_audit.bounded_value(event.input, budget.max_tool_payload_bytes),
                        agent_audit.bounded_value(event.output, budget.max_tool_payload_bytes),
                    )
                    # Audit persistence is synchronous SQLAlchemy; keep it off
                    # the event loop while preserving the same lease session.
                    await run_in_threadpool(agent_audit.persist_tool_call, user_id, conversation_id, bounded, lease)
                    if event.id not in tool_call_ids:
                        tool_call_ids.append(event.id)
                    payload: dict[str, object] = {"id": event.id, "name": event.name, "status": event.status}
                    if bounded.input is not None:
                        payload["input"] = agent_audit.redact_sensitive(bounded.input)
                    if bounded.output is not None:
                        payload["output"] = _tool_output(event.name, bounded.output)
                    yield _sse("tool.call", {"toolCall": payload})

            content = "".join(reply).strip()
            if not content:
                raise ValueError("Qwen returned an empty response")
            completion = await chat_service.save_stream_reply(
                user_id, conversation_id, content, reasoning, tool_call_ids, memory_system_prompt, lease
            )
            yield _sse("complete", completion)
        except StreamBudgetExceeded:
            logger.warning("Streaming Agent exceeded a resource budget for user %s", user_id)
            yield _sse("error", {"error": {
                "code": "STREAM_BUDGET_EXCEEDED",
                "message": "本次回复超出服务端资源上限，请重新发起会话",
            }})
        except Exception as exc:
            logger.error("Streaming Agent request failed for user %s (%s)", user_id, type(exc).__name__)
            yield _sse("error", {"error": {"code": "SYSTEM_INTERNAL_ERROR", "message": "纪灵暂时无法回复，请稍后重试"}})
        finally:
            # Cancel the pending model read before releasing the lease so a
            # disconnected client cannot leave generation running.
            aclose = getattr(events, "aclose", None)
            if aclose is not None:
                try:
                    await aclose()
                except BaseException:
                    pass
            if lease is not None:
                await run_in_threadpool(lease.close)


async def _with_heartbeat(events: AsyncIterator[object], interval: float) -> AsyncIterator[object]:
    """Yield upstream events, interleaving comments when the model is silent.

    The pending ``__anext__`` task is never cancelled on timeout, so emitting a
    heartbeat cannot abort the provider call. It is cancelled only when the
    consumer goes away (client disconnect or generator close).
    """
    iterator = events.__aiter__()
    pending: asyncio.Task[object] | None = asyncio.ensure_future(iterator.__anext__())
    try:
        while pending is not None:
            done, _ = await asyncio.wait({pending}, timeout=interval)
            if not done:
                yield SSE_HEARTBEAT
                continue
            try:
                event = pending.result()
            except StopAsyncIteration:
                return
            pending = asyncio.ensure_future(iterator.__anext__())
            yield event
    finally:
        if pending is not None:
            if not pending.done():
                pending.cancel()
            try:
                await pending
            except BaseException:
                pass


def _sse(event_type: str, payload: dict[str, object]) -> str:
    event = {
        "id": f"evt_{uuid4().hex}",
        "type": event_type,
        "channel": "chat",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        **payload,
    }
    return f"event: {event_type}\ndata: {json.dumps(event, ensure_ascii=False, default=str)}\n\n"


def _tool_output(name: str, value: object) -> object:
    if name == "load_skill":
        content = getattr(value, "content", value)
        if isinstance(content, str):
            return {"summary": agent_audit.redact_sensitive(content.partition("\n")[0][:160])}
    return agent_audit.redact_sensitive(value)
