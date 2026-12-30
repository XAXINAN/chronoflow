from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class InputFile(BaseModel):
    name: str = Field(max_length=255)
    mime_type: str = Field(max_length=100)
    data: str = Field(max_length=10_000_000)


class QuickEntryInput(BaseModel):
    kind: Literal['event', 'todo']
    text: str = Field(default='', max_length=15000)
    files: list[InputFile] = Field(default_factory=list, max_length=5)
    local_now: datetime


class QuickEntryDraft(BaseModel):
    title: str = Field(default='', max_length=200)
    time: str = Field(default='', max_length=40)
    start_time: str = Field(default='', max_length=40)
    end_time: str = Field(default='', max_length=40)
    notes: str = Field(default='', max_length=4000)
    place_name: str = Field(default='', max_length=200)
    address: str = Field(default='', max_length=500)


class QuickEntryOutput(QuickEntryDraft):
    items: list[QuickEntryDraft] = Field(default_factory=list, max_length=20)
    has_more: bool = False
