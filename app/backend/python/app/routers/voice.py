from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from ..config import settings
from ..dependencies import AuthenticatedUser, user_from_token
from ..schemas import ScheduleParseItem
from ..services import asr, schedule_parse

router = APIRouter()

_MAX_BYTES = 10 * 1024 * 1024
_SUPPORTED_FORMATS = {"amr", "mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "pcm"}


@router.post("/ai/voice/recognize", response_model=list[ScheduleParseItem])
async def recognize_voice(
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(user_from_token),
):
    if not settings.dashscope_api_key:
        raise HTTPException(503, "语音识别暂未配置")
    fmt = _extension(file.filename)
    if fmt not in _SUPPORTED_FORMATS:
        raise HTTPException(422, "不支持的音频格式，支持 amr/mp3/wav/m4a/aac/flac/ogg/opus")
    audio = await file.read()
    if not audio:
        raise HTTPException(422, "音频内容为空")
    if len(audio) > _MAX_BYTES:
        raise HTTPException(422, "音频文件过大，上限 10MB")
    try:
        text = await asr.transcribe(audio, fmt)
        if not text.strip():
            return []
        return await schedule_parse.parse_schedule_ocr(text)
    except HTTPException:
        raise
    except Exception as exc:
        logging.error("Voice recognition failed for user %s (%s)", user.id, type(exc).__name__)
        raise HTTPException(502, "语音识别失败，请稍后再试") from exc


def _extension(filename: str | None) -> str:
    if not filename or "." not in filename:
        return ""
    return filename.rsplit(".", 1)[-1].lower()
