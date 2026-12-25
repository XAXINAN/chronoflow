from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from ..dependencies import AuthenticatedUser, user_from_token
from ..schemas.errors import ErrorResponse
from ..schemas.voice import VoiceTranscriptionInput, VoiceTranscriptionOutput
from ..services.voice_transcription import (
    VoiceConfigurationError,
    VoiceInputError,
    VoiceTranscriptionError,
    transcribe_audio,
)

router = APIRouter()


@router.post(
    '/ai/voice/transcribe',
    response_model=VoiceTranscriptionOutput,
    responses={
        401: {'description': '未认证（缺令牌、令牌无效或会话失效）', 'model': ErrorResponse},
        403: {'description': '账号已停用', 'model': ErrorResponse},
        422: {'description': '音频无效或无法解码', 'model': ErrorResponse},
        502: {'description': '语音识别失败，请稍后重试', 'model': ErrorResponse},
        503: {'description': '语音识别服务尚未配置或认证数据库不可用', 'model': ErrorResponse},
    },
)
async def transcribe_voice(
    body: VoiceTranscriptionInput,
    user: AuthenticatedUser = Depends(user_from_token),
):
    try:
        text = await transcribe_audio(body.audio, body.format)
        return VoiceTranscriptionOutput(text=text)
    except VoiceInputError as exc:
        raise HTTPException(422, str(exc)) from exc
    except VoiceConfigurationError as exc:
        raise HTTPException(503, '语音识别服务尚未配置') from exc
    except VoiceTranscriptionError as exc:
        raise HTTPException(502, '语音识别失败，请稍后重试') from exc
