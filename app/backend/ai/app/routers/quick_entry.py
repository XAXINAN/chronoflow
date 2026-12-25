from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from ..dependencies import AuthenticatedUser, user_from_token
from ..schemas.errors import ErrorResponse
from ..schemas.quick_entry import QuickEntryInput, QuickEntryOutput
from ..services.quick_entry_service import (
    QuickEntryConfigurationError,
    QuickEntryInputError,
    QuickEntryRecognitionError,
    generate_quick_entry,
)

router = APIRouter()


@router.post(
    '/ai/quick-entry',
    response_model=QuickEntryOutput,
    responses={
        401: {'description': '未认证（缺令牌、令牌无效或会话失效）', 'model': ErrorResponse},
        403: {'description': '账号已停用', 'model': ErrorResponse},
        502: {'description': '识别失败，请稍后重试', 'model': ErrorResponse},
        503: {'description': '模型未配置或认证数据库不可用', 'model': ErrorResponse},
    },
)
async def quick_entry(body: QuickEntryInput, user: AuthenticatedUser = Depends(user_from_token)):
    try:
        return await generate_quick_entry(body)
    except QuickEntryInputError as exc:
        raise HTTPException(422, str(exc)) from exc
    except QuickEntryConfigurationError as exc:
        raise HTTPException(503, '智能识别服务尚未配置') from exc
    except QuickEntryRecognitionError as exc:
        raise HTTPException(502, '识别失败，请稍后重试') from exc
