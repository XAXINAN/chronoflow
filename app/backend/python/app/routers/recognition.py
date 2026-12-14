from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException

from ..config import settings
from ..dependencies import AuthenticatedUser, user_from_token
from ..schemas import ScheduleParseInput, ScheduleParseItem
from ..services import schedule_parse

router = APIRouter()


@router.post("/ai/schedule/parse", response_model=list[ScheduleParseItem])
async def parse_schedule(body: ScheduleParseInput, user: AuthenticatedUser = Depends(user_from_token)):
    if not settings.dashscope_api_key:
        raise HTTPException(503, "AI 识别暂未配置")
    try:
        return await schedule_parse.parse_schedule_ocr(body.ocr_text)
    except HTTPException:
        raise
    except Exception as exc:
        logging.error("Schedule parse failed for user %s (%s)", user.id, type(exc).__name__)
        raise HTTPException(502, "识别失败，请稍后再试") from exc
