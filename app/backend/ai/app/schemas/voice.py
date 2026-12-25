from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

# Base64 of MAX_AUDIO_BYTES (6 MB) is about 8 million characters, below the
# 12 MB reverse-proxy request limit.
MAX_AUDIO_DATA_LENGTH = 8_000_000

VoiceFormat = Literal[
    'amr', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'pcm', 'webm'
]


class VoiceTranscriptionInput(BaseModel):
    audio: str = Field(max_length=MAX_AUDIO_DATA_LENGTH)
    format: VoiceFormat


class VoiceTranscriptionOutput(BaseModel):
    text: str
