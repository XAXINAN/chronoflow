from __future__ import annotations

import json
import logging
import re
from datetime import timedelta

from langchain_core.messages import HumanMessage

from ..schemas.quick_entry import QuickEntryDraft, QuickEntryInput, QuickEntryOutput
from .document_extraction import DocumentExtractionError, extract_file_content
from .prompts import build_quick_entry_content
from .provider import llm_provider

logger = logging.getLogger(__name__)

_EXPLICIT_NOON_TWELVE = re.compile(r'(?:中午|正午)\s*(?:12|十二)\s*(?:点|时|[:：]\s*\d{1,2})')
_EXPLICIT_MIDNIGHT = re.compile(
    r'(?:凌晨|午夜|半夜)\s*(?:0|零|12)?\s*(?:点|时|[:：])'
    r'|(?:0|零)\s*(?:点|时)'
    r'|(?<!\d)00\s*[:：]\s*\d{2}'
)


class QuickEntryInputError(Exception):
    """The request has no usable text/files or a file cannot be read."""


class QuickEntryConfigurationError(Exception):
    """The model provider is not configured."""


class QuickEntryRecognitionError(Exception):
    """The model call or its response failed."""


def _validate_request(body: QuickEntryInput) -> None:
    if not body.text.strip() and not body.files:
        raise QuickEntryInputError('请输入内容或添加文件')
    if sum(len(item.data) for item in body.files) > 10_000_000:
        raise QuickEntryInputError('识别文件总大小超过限制，请减少文件或压缩后重试')


def _apply_tomorrow_date_fallback(output: QuickEntryOutput, body: QuickEntryInput) -> None:
    # A leading, unambiguous “明天” specifies a date even without a clock time.
    # Do not override the model or infer from documents and competing dates.
    if (not output.time and not output.start_time and not output.end_time
            and len(output.items) <= 1 and not body.files
            and re.match(r'^\s*明天(?=[\u4e00-\u9fff\s，,])', body.text)
            and not re.search(r'今天|后天|大后天|昨天|下周|本周|这周|周[一二三四五六日天]|星期|\d+[月日号点时:：]|上午|下午|晚上|中午|凌晨|之前|以前|以后|之后|前后|截至|截止|取消|不要|不用|不是', body.text[body.text.index('明天') + 2:])):
        fallback_date = (body.local_now.date() + timedelta(days=1)).isoformat()
        output.time = fallback_date
        output.start_time = fallback_date
        if len(output.items) == 1:
            output.items[0].time = output.time
            output.items[0].start_time = output.start_time


def _normalize_explicit_noon_times(output: QuickEntryOutput, body: QuickEntryInput) -> None:
    # Some models turn “中午 12 点” into 00:00 because of 12-hour clock confusion.
    if (not body.text or not _EXPLICIT_NOON_TWELVE.search(body.text)
            or _EXPLICIT_MIDNIGHT.search(body.text)):
        return
    for draft in [output, *output.items]:
        for field in ('time', 'start_time', 'end_time'):
            value = getattr(draft, field)
            if re.fullmatch(r'\d{4}-\d{2}-\d{2}T00:\d{2}', value):
                setattr(draft, field, f'{value[:11]}12{value[13:]}')
            elif len(output.items) <= 1 and re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
                setattr(draft, field, f'{value}T12:00')


def _sync_draft_times(draft: QuickEntryDraft) -> None:
    # Keep legacy time populated for older clients while exposing the explicit range.
    if not draft.start_time and draft.time and draft.time != draft.end_time:
        draft.start_time = draft.time
    if not draft.time:
        draft.time = draft.start_time or draft.end_time


async def generate_quick_entry(body: QuickEntryInput) -> QuickEntryOutput:
    _validate_request(body)
    content = build_quick_entry_content(body.kind, body.text, body.local_now)
    has_image = False
    for item in body.files:
        try:
            parts, file_has_image = await extract_file_content(item)
        except DocumentExtractionError as exc:
            raise QuickEntryInputError(str(exc)) from exc
        content.extend(parts)
        has_image = has_image or file_has_image
    if sum(len(part.get('image_url', {}).get('url', '')) for part in content) > 10_000_000:
        raise QuickEntryInputError('转换后的图片总量过大，请减少文件或页数')
    try:
        provider = llm_provider()
        model = provider.create_vision_model() if has_image else provider.create_chat_model()
    except RuntimeError as exc:
        raise QuickEntryConfigurationError() from exc
    try:
        response = await model.ainvoke([HumanMessage(content=content)])
        result = response.content
        if not isinstance(result, str):
            raise ValueError('unexpected model response')
        result = result.strip()
        if result.startswith('```'):
            result = result.split('\n', 1)[1].rsplit('```', 1)[0].strip()
        parsed = json.loads(result)
        if isinstance(parsed, list):
            parsed = {'items': parsed}
        if not isinstance(parsed, dict):
            raise ValueError('unexpected model response')
        output = QuickEntryOutput.model_validate(parsed)
        if output.items:
            first = output.items[0]
            for field in QuickEntryDraft.model_fields:
                setattr(output, field, getattr(first, field))
        _apply_tomorrow_date_fallback(output, body)
        _normalize_explicit_noon_times(output, body)
        for draft in [output, *output.items]:
            _sync_draft_times(draft)
        return output
    except Exception as exc:
        logger.warning('Quick entry failed: %s', type(exc).__name__)
        raise QuickEntryRecognitionError() from exc
