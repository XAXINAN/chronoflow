"""端侧 OCR 文本 → 结构化日程（通义千问一次性提取）。"""
from __future__ import annotations

from datetime import datetime

from fastapi import HTTPException

from ..agent.provider import llm_provider
from ..schemas import ScheduleParseItem, ScheduleParseOutput

_SYSTEM_PROMPT = """你是日程提取专家，把用户提供的 OCR 文字精准转化为结构化日程 JSON。

每条日程输出一个对象，字段：
- title：必填，核心事件名，简洁清晰（如"项目评审会""牙医预约"）。
- event_date：必填，YYYY-MM-DD。
  - 有年份直接提取；只有月日补当前年份（已过则用明年）。
  - 相对时间："明天"/"后天"/"下周三"/"本周四"等换算成具体日期；完全无日期用当前日期。
- event_time：必填，HH:mm。
  - 上午默认 09:00，下午 14:00，晚上 19:00；"下午3点"→15:00，"今晚8点"→20:00。
  - 完全无时间按上下文推断，实在无法推断用当前时间。
- location：有明确地点则提取，否则 null。
- remark：有补充说明则提取，否则 null。

多事件：OCR 含多个独立事件时返回多个对象（如"上午9点开会，下午2点见客户"）。
当前日期：{CURRENT_DATE}，当前时间：{CURRENT_TIME}。
"""


def _system_prompt() -> str:
    now = datetime.now()
    return _SYSTEM_PROMPT.format(
        CURRENT_DATE=now.strftime("%Y年%m月%d日"),
        CURRENT_TIME=now.strftime("%H:%M"),
    )


def _structured_model():
    # 复用既有 Qwen provider（与纪灵相同的模型、密钥与超时），仅约束输出结构。
    return llm_provider().create_chat_model().with_structured_output(ScheduleParseOutput)


async def parse_schedule_ocr(ocr_text: str) -> list[ScheduleParseItem]:
    text = ocr_text.strip()
    if not text:
        raise HTTPException(400, "未识别到文字")
    model = _structured_model()
    result = await model.ainvoke([
        {"role": "system", "content": _system_prompt()},
        {"role": "user", "content": text},
    ])
    return list(result.schedules)
