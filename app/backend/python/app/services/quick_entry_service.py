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
    if (not output.time and len(output.items) <= 1 and not body.files
            and re.match(r'^\s*明天(?=[\u4e00-\u9fff\s，,])', body.text)
            and not re.search(r'今天|后天|大后天|昨天|下周|本周|这周|周[一二三四五六日天]|星期|\d+[月日号点时:：]|上午|下午|晚上|中午|凌晨|之前|以前|以后|之后|前后|截至|截止|取消|不要|不用|不是', body.text[body.text.index('明天') + 2:])):
        output.time = (body.local_now.date() + timedelta(days=1)).isoformat()
        if len(output.items) == 1:
            output.items[0].time = output.time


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
        return output
    except Exception as exc:
        logger.warning('Quick entry failed: %s', type(exc).__name__)
        raise QuickEntryRecognitionError() from exc
