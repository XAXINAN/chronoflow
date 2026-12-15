from __future__ import annotations

from typing import Protocol

from langchain_openai import ChatOpenAI

from ..config import settings


class LlmProvider(Protocol):
    def create_chat_model(self) -> ChatOpenAI: ...
    def create_vision_model(self) -> ChatOpenAI: ...
class QwenOpenAIProvider:
    """OpenAI-compatible Qwen provider for Agent chat and memory."""

    def create_chat_model(self) -> ChatOpenAI:
        if not settings.dashscope_api_key:
            raise RuntimeError("AI 对话暂未配置")
        return ChatOpenAI(
            model=settings.qwen_model,
            api_key=settings.dashscope_api_key,
            base_url=settings.qwen_base_url,
            temperature=settings.qwen_temperature,
            timeout=settings.qwen_timeout_seconds,
            max_retries=settings.qwen_max_retries,
        )

    def create_vision_model(self) -> ChatOpenAI:
        return self.create_chat_model().model_copy(update={"model_name": (settings.qwen_vision_model or settings.qwen_model), "extra_body": {"enable_thinking": False}})

    async def check_readiness(self) -> dict[str, object]:
        try:
            await self.create_chat_model().ainvoke("Return exactly: ready")
        except Exception as exc:
            return {"ok": False, "model": settings.qwen_model, "error": type(exc).__name__}
        return {"ok": True, "model": settings.qwen_model}


def _provider() -> LlmProvider:
    return _QWEN_PROVIDER


_QWEN_PROVIDER = QwenOpenAIProvider()


def llm_provider() -> LlmProvider:
    return _provider()

