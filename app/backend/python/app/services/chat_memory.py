from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any, cast

from langchain_core.messages.utils import count_tokens_approximately
from langchain_openai import ChatOpenAI
from sqlalchemy.orm import Session

from ..config import settings
from ..models import ChatConversation, ChatMessage

AUTO_CONTEXT_THRESHOLD_PERCENT = 70.0
HARD_CONTEXT_THRESHOLD_PERCENT = 95.0


class ChatContextLimitReached(Exception):
    pass


@dataclass(frozen=True)
class PreparedChatContext:
    messages: list[dict[str, str]]
    system_prompt: str
    compacted: bool


@lru_cache(maxsize=1)
def memory_model() -> ChatOpenAI:
    return ChatOpenAI(
        model=settings.qwen_model,
        api_key=settings.dashscope_api_key,
        base_url=settings.qwen_base_url,
        temperature=0,
        timeout=settings.qwen_timeout_seconds,
        max_retries=settings.qwen_max_retries,
    )


def usage_percent(tokens: int) -> float:
    return round(min(100.0, tokens / settings.qwen_context_window_tokens * 100), 1)


def context_tokens(system_prompt: str, summary: str | None, messages: Sequence[ChatMessage | dict[str, str]]) -> int:
    prepared: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    if summary:
        prepared.append({"role": "system", "content": memory_instruction(summary)})
    for message in messages:
        role = message["role"] if isinstance(message, dict) else message.role
        content = message["content"] if isinstance(message, dict) else message.content
        if role in {"user", "assistant"}:
            prepared.append({"role": role, "content": content})
    return int(count_tokens_approximately(cast(Any, prepared)))


def memory_instruction(summary: str) -> str:
    return f"以下是此前对话的压缩记忆，请作为真实会话上下文继续回答：\n{summary}"


def system_prompt_with_memory(system_prompt: str, summary: str | None) -> str:
    return f"{system_prompt}\n\n{memory_instruction(summary)}" if summary else system_prompt


@dataclass(frozen=True)
class CompactionWork:
    """Everything needed to summarize older turns without holding a session."""

    message: str
    transcript: str
    prior_summary: str | None
    message_count: int
    system_prompt: str


@dataclass(frozen=True)
class PreparationPlan:
    messages: list[dict[str, str]]
    tokens: int
    compaction: CompactionWork | None


def plan_message(
    conversation: ChatConversation,
    history: list[ChatMessage],
    message: str,
    system_prompt: str,
    *,
    force_compaction: bool = False,
) -> PreparationPlan:
    """Decide the bounded context for one turn.

    ``history`` is expected to start at ``conversation.compacted_message_count``
    and is already capped by the caller, so this function never loads or copies
    the full conversation history.
    """
    candidate = {"role": "user", "content": message}
    candidate_messages = [
        *({"role": item.role, "content": item.content} for item in history),
        candidate,
    ]
    candidate_tokens = context_tokens(system_prompt, conversation.memory_summary, candidate_messages)
    completed_turns = sum(item.role == "assistant" for item in history)
    should_compact = (
        force_compaction
        or completed_turns >= 30
        or usage_percent(candidate_tokens) >= AUTO_CONTEXT_THRESHOLD_PERCENT
    )
    if should_compact and history:
        return PreparationPlan(
            messages=[candidate],
            tokens=0,
            compaction=CompactionWork(
                message=message,
                transcript="\n".join(f"{item.role}: {item.content}" for item in history),
                prior_summary=conversation.memory_summary,
                message_count=len(history),
                system_prompt=system_prompt,
            ),
        )
    if usage_percent(candidate_tokens) >= HARD_CONTEXT_THRESHOLD_PERCENT:
        raise ChatContextLimitReached
    return PreparationPlan(messages=candidate_messages, tokens=candidate_tokens, compaction=None)


def compaction_prompt(work: CompactionWork) -> str:
    return (
        "请将以下对话压缩为可供后续模型继续对话的中文记忆摘要。保留用户目标、"
        "明确事实、偏好、决策、未完成事项、工具结果和引用来源；删除寒暄与重复内容。"
        "只输出摘要正文，不超过 1200 个汉字。\n\n"
        f"已有摘要：\n{work.prior_summary or '无'}\n\n新增对话：\n{work.transcript}"
    )


async def summarize_compaction(work: CompactionWork) -> str:
    response = await memory_model().ainvoke(compaction_prompt(work))
    summary = extract_model_text(response).strip()
    if not summary:
        raise RuntimeError("模型未返回记忆摘要")
    return summary


def apply_compaction(
    conversation: ChatConversation,
    work: CompactionWork,
    summary: str,
) -> PreparedChatContext:
    candidate = [{"role": "user", "content": work.message}]
    tokens = context_tokens(work.system_prompt, summary, candidate)
    if usage_percent(tokens) >= HARD_CONTEXT_THRESHOLD_PERCENT:
        raise ChatContextLimitReached
    conversation.memory_summary = summary
    conversation.compacted_message_count += work.message_count
    conversation.context_tokens = tokens
    conversation.last_compacted_at = datetime.now(timezone.utc)
    return PreparedChatContext(
        messages=candidate,
        system_prompt=system_prompt_with_memory(work.system_prompt, summary),
        compacted=True,
    )


def refresh_usage(
    db: Session,
    conversation: ChatConversation,
    history: list[ChatMessage],
    system_prompt: str,
) -> None:
    conversation.context_tokens = context_tokens(system_prompt, conversation.memory_summary, history)
    db.commit()


def extract_model_text(value: object) -> str:
    content = getattr(value, "content", value)
    if isinstance(content, str):
        return content
    if isinstance(content, Sequence) and not isinstance(content, (str, bytes)):
        parts: list[str] = []
        for item in cast(Sequence[object], content):
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, Mapping):
                text = cast(Mapping[object, object], item).get("text")
                if isinstance(text, str):
                    parts.append(text)
        return "".join(parts)
    return ""
