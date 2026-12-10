from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ChatInput(BaseModel):
    conversation_id: int | None = None
    message: str = Field(min_length=1, max_length=4000)
    request_id: str | None = Field(default=None, min_length=1, max_length=100)


class ChatOutput(BaseModel):
    reply: str


class ChatConversationOut(BaseModel):
    id: int
    title: str
    updated_at: datetime
    message_count: int
    context_tokens: int
    context_window_tokens: int
    context_usage_percent: float
    compacted_message_count: int
    last_compacted_at: datetime | None


class ChatMessageOut(BaseModel):
    id: int
    role: str
    content: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
