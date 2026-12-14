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


class ScheduleParseInput(BaseModel):
    ocr_text: str = Field(min_length=1, max_length=20000)


class ScheduleParseItem(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    event_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$", description="YYYY-MM-DD")
    event_time: str = Field(pattern=r"^\d{2}:\d{2}$", description="HH:mm")
    location: str | None = Field(default=None, max_length=200)
    remark: str | None = Field(default=None, max_length=4000)


class ScheduleParseOutput(BaseModel):
    schedules: list[ScheduleParseItem] = Field(default_factory=list)
