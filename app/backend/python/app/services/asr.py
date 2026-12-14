"""音频 → 文字（DashScope paraformer 实时 ASR，WebSocket 流式）。"""
from __future__ import annotations

import asyncio
import json
import subprocess
import tempfile
import uuid
from pathlib import Path

import websockets
from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from ..config import settings

_DASHSCOPE_WS_URL = "wss://dashscope.aliyuncs.com/api-ws/v1/inference/"
_CHUNK = 16_384
# 实时 ASR 只可靠流式解码 wav/pcm；其余压缩容器先转成 wav。
_PCM_FORMATS = {"wav", "pcm"}


async def transcribe(audio: bytes, fmt: str) -> str:
    """把音频字节转成中文文字；未识别到内容返回空串。"""
    if not settings.dashscope_api_key:
        raise HTTPException(503, "语音识别暂未配置")
    fmt = (fmt or "").lower().strip(".")
    if fmt not in _PCM_FORMATS:
        audio = await run_in_threadpool(_to_wav16k, audio, fmt)
    return await _realtime_transcribe(audio)


def _to_wav16k(audio: bytes, fmt: str) -> bytes:
    """用 ffmpeg 转成 16kHz 单声道 PCM wav，供实时 ASR 使用。"""
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / f"in.{fmt or 'bin'}"
        dst = Path(tmp) / "out.wav"
        src.write_bytes(audio)
        try:
            subprocess.run(
                ["ffmpeg", "-y", "-i", str(src), "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", "-f", "wav", str(dst)],
                check=True, capture_output=True,
            )
        except (subprocess.CalledProcessError, FileNotFoundError) as exc:
            raise HTTPException(422, "无法解码该音频，请尝试 wav/mp3/m4a/amr 格式") from exc
        return dst.read_bytes()


async def _realtime_transcribe(audio: bytes) -> str:
    task_id = uuid.uuid4().hex
    sentences: dict[int, str] = {}

    async with websockets.connect(
        _DASHSCOPE_WS_URL,
        additional_headers={"Authorization": f"bearer {settings.dashscope_api_key}"},
        open_timeout=15,
        close_timeout=5,
    ) as ws:
        await ws.send(json.dumps({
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
        for off in range(0, len(audio), _CHUNK):
            await ws.send(audio[off:off + _CHUNK])
        await ws.send(json.dumps({
            "header": {"action": "finish-task", "task_id": task_id, "streaming": "duplex"},
            "payload": {"input": {}},
        }))

        async def _receive() -> None:
            while True:
                message = await ws.recv()
                if isinstance(message, bytes):
                    continue
                root = json.loads(message)
                event = (root.get("header") or {}).get("event")
                if event == "result-generated":
                    sentence = ((root.get("payload") or {}).get("output") or {}).get("sentence") or {}
                    sid = sentence.get("sentence_id", 0)
                    text = sentence.get("text", "")
                    if text:
                        sentences[sid] = text
                elif event == "task-finished":
                    return
                elif event == "task-failed":
                    header = root.get("header") or {}
                    detail = header.get("error_message") or header.get("message") or "请重试"
                    raise HTTPException(502, f"语音识别失败：{detail}")

        await asyncio.wait_for(_receive(), timeout=settings.asr_timeout_seconds)

    return "".join(sentences.values()).strip()
