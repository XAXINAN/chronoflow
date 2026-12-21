from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from ..dependencies import AuthenticatedUser, user_from_token
from ..schemas.quick_entry import QuickEntryInput, QuickEntryOutput
from ..services.quick_entry_service import (
    QuickEntryConfigurationError,
    QuickEntryInputError,
    QuickEntryRecognitionError,
    generate_quick_entry,
)

router = APIRouter()


@router.post('/ai/quick-entry', response_model=QuickEntryOutput)
async def quick_entry(body: QuickEntryInput, user: AuthenticatedUser = Depends(user_from_token)):
    try:
        return await generate_quick_entry(body)
    except QuickEntryInputError as exc:
        raise HTTPException(422, str(exc)) from exc
    except QuickEntryConfigurationError as exc:
        raise HTTPException(503, '智能识别服务尚未配置') from exc
    except QuickEntryRecognitionError as exc:
        raise HTTPException(502, '识别失败，请稍后重试') from exc
