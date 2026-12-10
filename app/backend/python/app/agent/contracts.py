"""Data exchanged between the agent runner, streaming and audit services."""
from __future__ import annotations

from collections.abc import AsyncIterator, Mapping, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Protocol

if TYPE_CHECKING:
    from .configuration import SelectedSkill


@dataclass(frozen=True, slots=True)
class AgentRequest:
    messages: Sequence[Mapping[str, object]]
    system_prompt: str
    skills: Sequence[SelectedSkill]


@dataclass(frozen=True, slots=True)
class ContentDelta:
    delta: str


@dataclass(frozen=True, slots=True)
class ReasoningDelta:
    delta: str


@dataclass(frozen=True, slots=True)
class ToolCallEvent:
    id: str
    name: str
    status: str
    input: object | None = None
    output: object | None = None


AgentEvent = ContentDelta | ReasoningDelta | ToolCallEvent


class StreamingAgent(Protocol):
    def stream(self, request: AgentRequest) -> AsyncIterator[AgentEvent]: ...
