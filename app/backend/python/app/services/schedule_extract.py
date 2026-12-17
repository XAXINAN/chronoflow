"""千问文件理解日程提取：
关卡1 入参校验 -> 关卡2 文件上传百炼(purpose=file-extract)+轮询 processed+qwen-doc-turbo 抽取(图片分流 qwen-vl-max)
-> 关卡3 JSON+正则后置校验。分层关卡，失败即熔断，不无脑重试。"""
from __future__ import annotations

import base64 as _base64
import io
import json
import logging
import re
import time

from openai import OpenAI

from ..config import settings

logger = logging.getLogger("schedule_extract")

USER_PROMPT = """从这份文件中提取所有日程/事件，只输出 JSON 数组（不要 markdown 代码块、不要解释）。
每个元素：{"title":"日程名称","start_at":"ISO8601带时区 如 2026-12-20T09:00:00+08:00","end_at":"ISO8601 或 null","place_name":"地点或 null","notes":"备注或 null","reminder_minutes":整数或 null}
规则：
- 只提取有明确日期或时间信息的日程，不要臆造。
- 时间用 Asia/Shanghai(+08:00)，中文时间换算 24 小时制 ISO。
- 没有日程就输出 []。"""

_MIME = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "doc": "application/msword",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "xls": "application/vnd.ms-excel",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "ppt": "application/vnd.ms-powerpoint",
    "txt": "text/plain",
    "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "bmp": "image/bmp",
}
_IMAGE_EXT = {"png", "jpg", "jpeg", "bmp"}
_POLL_TIMEOUT = 120      # 文件处理轮询总超时（秒）
_POLL_INTERVAL = 2       # 轮询间隔


def _log(task_id: str, stage: str, msg: str, level: int = logging.INFO) -> None:
    logger.log(level, "[taskId=%s stage=%s] %s", task_id or "-", stage, msg)


def _client() -> OpenAI:
    return OpenAI(api_key=settings.dashscope_api_key, base_url=settings.qwen_base_url)


def _extract_via_doc(client: OpenAI, tid: str, file_bytes: bytes, filename: str, ext: str, mime: str) -> str:
    """文档类：上传 file-extract -> 轮询 processed -> qwen-doc-turbo(system: fileid://)。"""
    # 阶段1：上传文件，purpose=file-extract 拿 file_id
    # 百炼要求文件名 < 255 字符，长中文文件名会被拒；用短名，原 filename 仅用于日志。
    short_name = f"upload.{ext}" if ext else "upload.bin"
    try:
        uploaded = client.files.create(
            file=(short_name, io.BytesIO(file_bytes), mime),
            purpose="file-extract",
        )
    except Exception as e:
        _log(tid, "file_upload", f"上传失败：{e}", logging.ERROR)
        raise RuntimeError("文件上传至百炼失败")
    file_id = uploaded.id
    _log(tid, "file_upload", f"uploaded file_id={file_id}")

    # 阶段2：轮询文件状态，等待 processed；超时/失败即熔断
    deadline = time.time() + _POLL_TIMEOUT
    while time.time() < deadline:
        try:
            cur = client.files.retrieve(file_id)
        except Exception as e:
            _log(tid, "file_poll", f"轮询失败：{e}", logging.ERROR)
            raise RuntimeError("文件处理状态查询失败")
        status = getattr(cur, "status", None)
        if status == "processed":
            _log(tid, "file_poll", "processed")
            break
        if status in ("failed", "error"):
            _log(tid, "file_poll", f"处理失败 status={status}", logging.ERROR)
            raise RuntimeError("文件处理失败")
        time.sleep(_POLL_INTERVAL)
    else:
        _log(tid, "file_poll", f"轮询超时（{_POLL_TIMEOUT}s）", logging.ERROR)
        raise RuntimeError("文件处理超时，请重试")

    # 阶段3：system 消息以 fileid:// 引用文件，调用 qwen-doc-turbo 抽取
    try:
        resp = client.chat.completions.create(
            model=settings.qwen_doc_model,
            temperature=0,
            messages=[
                {"role": "system", "content": f"fileid://{file_id}"},
                {"role": "user", "content": USER_PROMPT},
            ],
        )
    except Exception as e:
        _log(tid, "llm_extract", f"模型调用失败：{e}", logging.ERROR)
        raise RuntimeError("大模型抽取失败")
    content = (resp.choices[0].message.content or "").strip()
    _log(tid, "llm_extract", f"returned len={len(content)}")
    if not content:
        _log(tid, "llm_extract", "空返回", logging.ERROR)
        raise RuntimeError("AI 未返回内容")
    return content


def _extract_via_vision(client: OpenAI, tid: str, file_bytes: bytes, mime: str) -> str:
    """图片类：qwen-vl-max + image_url（base64 data URI，兼容模式支持）。"""
    data_uri = f"data:{mime};base64,{_base64.b64encode(file_bytes).decode()}"
    try:
        resp = client.chat.completions.create(
            model=settings.qwen_vision_model,
            temperature=0,
            messages=[{"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": data_uri}},
                {"type": "text", "text": USER_PROMPT},
            ]}],
        )
    except Exception as e:
        _log(tid, "llm_extract", f"视觉模型调用失败：{e}", logging.ERROR)
        raise RuntimeError("图片识别失败")
    content = (resp.choices[0].message.content or "").strip()
    _log(tid, "llm_extract", f"vision returned len={len(content)}")
    if not content:
        _log(tid, "llm_extract", "vision 空返回", logging.ERROR)
        raise RuntimeError("AI 未返回内容")
    return content


def extract_schedules_from_file(task_id: str, filename: str, filetype: str, b64: str) -> list[dict]:
    """关卡式：入参校验 -> qwen 文件理解抽取 -> JSON 后置校验。任意一关失败抛 RuntimeError，不重试。"""
    tid = task_id or filename or "-"
    # 关卡1：入参校验
    if not b64:
        _log(tid, "upload", "文件 base64 为空", logging.ERROR)
        raise RuntimeError("文件内容为空")
    ft = (filetype or "").lower().lstrip(".")
    mime = _MIME.get(ft)
    if not mime:
        _log(tid, "upload", f"不支持的文件类型：{filetype}", logging.ERROR)
        raise RuntimeError(f"不支持的文件类型：{filetype}")
    try:
        raw = _base64.b64decode(b64, validate=True)
    except Exception as e:
        _log(tid, "upload", f"base64 解码失败：{e}", logging.ERROR)
        raise RuntimeError("文件数据损坏")
    if not raw:
        _log(tid, "upload", "解码后文件为空", logging.ERROR)
        raise RuntimeError("文件内容为空")
    if not settings.dashscope_api_key:
        _log(tid, "llm_extract", "DASHSCOPE_API_KEY 未配置", logging.ERROR)
        raise RuntimeError("AI 服务未配置")

    # 关卡2：上传 + 轮询 + 抽取（图片分流 qwen-vl-max）
    client = _client()
    if ft in _IMAGE_EXT:
        if not settings.qwen_vision_model:
            _log(tid, "llm_extract", "视觉模型未配置", logging.ERROR)
            raise RuntimeError("图片识别未配置")
        content = _extract_via_vision(client, tid, raw, mime)
    else:
        content = _extract_via_doc(client, tid, raw, filename, ft, mime)

    # 关卡3：JSON 后置校验（正则仅定位 JSON，不参与识别）
    match = re.search(r"\[.*\]", content, re.DOTALL)
    if not match:
        _log(tid, "json_check", f"输出非 JSON 数组 content={content[:200]}", logging.ERROR)
        raise RuntimeError("文档解析失败，无法识别日程")
    try:
        items = json.loads(match.group(0))
    except Exception as e:
        _log(tid, "json_check", f"JSON 解析失败：{e}", logging.ERROR)
        raise RuntimeError("文档解析失败，无法识别日程")
    if not isinstance(items, list):
        _log(tid, "json_check", "输出非数组", logging.ERROR)
        raise RuntimeError("文档解析失败，无法识别日程")

    result: list[dict] = []
    for it in items:
        if not isinstance(it, dict):
            continue
        result.append({
            "title": str(it.get("title") or "").strip()[:200] or None,
            "start_at": it.get("start_at"),
            "end_at": it.get("end_at"),
            "place_name": it.get("place_name"),
            "notes": it.get("notes"),
            "reminder_minutes": it.get("reminder_minutes"),
        })
    _log(tid, "json_check", f"成功 items={len(result)}")
    if not result:
        raise RuntimeError("未从文档中识别出任何日程")
    return result
