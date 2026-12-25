"""语音转文字：用 DashScope paraformer 实时 ASR 识别用户上传的短语音。"""
from __future__ import annotations

import asyncio
import base64
import binascii
import json
import logging
import subprocess
import tempfile
import uuid
from pathlib import Path

import websockets

from ..config import settings

logger = logging.getLogger(__name__)

_DASHSCOPE_WS_URL = "wss://dashscope.aliyuncs.com/api-ws/v1/inference/"
_CHUNK = 16_384
_PCM_FORMATS = {"wav", "pcm"}
MAX_AUDIO_BYTES = 6_000_000


class VoiceConfigurationError(Exception):
    """ASR 服务未配置。"""


class VoiceInputError(Exception):
    """音频为空、格式非法或无法解码。"""


class VoiceTranscriptionError(Exception):
    """上游 ASR 调用失败。"""


def _decode_audio(data: str) -> bytes:
    try:
        audio = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise VoiceInputError("音频数据无效，请重新录音") from exc
    if not audio:
        raise VoiceInputError("音频内容为空")
    if len(audio) > MAX_AUDIO_BYTES:
        raise VoiceInputError("录音过长，请分次录制或缩短后重试")
    return audio


def _to_wav16k(audio: bytes, fmt: str) -> bytes:
    """把手机录制的 m4a/aac 等压缩音频转成 16kHz 单声道 wav。"""
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp) / f"input.{fmt}"
        target = Path(tmp) / "output.wav"
        source.write_bytes(audio)
        try:
            subprocess.run(
                [
                    "ffmpeg", "-nostdin", "-y", "-i", str(source),
                    "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le",
                    "-f", "wav", str(target),
                ],
                check=True,
                capture_output=True,
                timeout=30,
            )
        except (subprocess.CalledProcessError, FileNotFoundError, subprocess.TimeoutExpired) as exc:
            logger.warning("Audio conversion failed: %s", type(exc).__name__)
            raise VoiceInputError("无法解码该音频，请重新录音或换一段语音") from exc
        return target.read_bytes()


async def _realtime_transcribe(audio: bytes) -> str:
    task_id = uuid.uuid4().hex
    sentences: dict[int, str] = {}

    async with websockets.connect(
        _DASHSCOPE_WS_URL,
        additional_headers={"Authorization": f"bearer {settings.dashscope_api_key}"},
        open_timeout=15,
        close_timeout=5,
    ) as websocket:
        await websocket.send(json.dumps({
            "header": {"action": "run-task", "task_id": task_id, "streaming": "duplex"},
            "payload": {
                "model": settings.asr_model,
                "task_group": "audio",
                "task": "asr",
                "function": "recognition",
                "input": {},
                "parameters": {"format": "wav", "sample_rate": 16000, "language_hints": ["zh"]},
            },
        }))
        for offset in range(0, len(audio), _CHUNK):
            await websocket.send(audio[offset:offset + _CHUNK])
        await websocket.send(json.dumps({
            "header": {"action": "finish-task", "task_id": task_id, "streaming": "duplex"},
            "payload": {"input": {}},
        }))

        async def _receive() -> None:
            while True:
                message = await websocket.recv()
                if isinstance(message, bytes):
                    continue
                root = json.loads(message)
                event = (root.get("header") or {}).get("event")
                if event == "result-generated":
                    sentence = ((root.get("payload") or {}).get("output") or {}).get("sentence") or {}
                    sentence_id = sentence.get("sentence_id", 0)
                    text = sentence.get("text", "")
                    if isinstance(sentence_id, int) and isinstance(text, str) and text:
                        sentences[sentence_id] = text
                elif event == "task-finished":
                    return
                elif event == "task-failed":
                    raise VoiceTranscriptionError()

        await asyncio.wait_for(_receive(), timeout=settings.asr_timeout_seconds)

    return "".join(sentences[key] for key in sorted(sentences)).strip()


async def transcribe_audio(audio_data: str, fmt: str) -> str:
    if not settings.dashscope_api_key:
        raise VoiceConfigurationError()
    audio = _decode_audio(audio_data)
    if fmt not in _PCM_FORMATS:
        audio = await asyncio.to_thread(_to_wav16k, audio, fmt)
    try:
        return await _realtime_transcribe(audio)
    except VoiceTranscriptionError:
        raise
    except Exception as exc:
        logger.warning("Voice transcription failed: %s", type(exc).__name__)
        raise VoiceTranscriptionError() from exc
