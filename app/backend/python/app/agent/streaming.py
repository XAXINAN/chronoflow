from __future__ import annotations

import json
import logging
from collections.abc import AsyncIterator, Sequence
from datetime import datetime, timezone
from uuid import uuid4

from ..services import agent_audit, chat as chat_service
from .configuration import SelectedSkill
from .runner import (
    AgentRequest,
    ContentDelta,
    LangChainAgentRunner,
    ReasoningDelta,
    ToolCallEvent,
)

logger = logging.getLogger(__name__)


class ChatStreamingService:
    def __init__(self, agent_runner: LangChainAgentRunner) -> None:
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
        reply: list[str] = []
        reasoning: list[str] = []
        tool_call_ids: list[str] = []
        try:
            async for event in self._agent_runner.stream(request):
                if isinstance(event, ContentDelta):
                    reply.append(event.delta)
                    yield _sse("content.delta", {"delta": event.delta, "sequence": len(reply)})
                elif isinstance(event, ReasoningDelta):
                    reasoning.append(event.delta)
                    yield _sse("reasoning.delta", {"delta": event.delta, "sequence": len(reasoning)})
                elif isinstance(event, ToolCallEvent):
                    agent_audit.persist_tool_call(user_id, conversation_id, event, lease)
                    if event.id not in tool_call_ids:
                        tool_call_ids.append(event.id)
                    payload: dict[str, object] = {"id": event.id, "name": event.name, "status": event.status}
                    if event.input is not None:
                        payload["input"] = agent_audit.redact_sensitive(event.input)
                    if event.output is not None:
                        payload["output"] = _tool_output(event.name, event.output)
                    yield _sse("tool.call", {"toolCall": payload})

            content = "".join(reply).strip()
            if not content:
                raise ValueError("Qwen returned an empty response")
            completion = await chat_service.save_stream_reply(
                user_id, conversation_id, content, reasoning, tool_call_ids, memory_system_prompt, lease
            )
            yield _sse("complete", completion)
        except Exception as exc:
            logger.error("Streaming Agent request failed for user %s (%s)", user_id, type(exc).__name__)
            yield _sse("error", {"error": {"code": "SYSTEM_INTERNAL_ERROR", "message": "纪灵暂时无法回复，请稍后重试"}})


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
