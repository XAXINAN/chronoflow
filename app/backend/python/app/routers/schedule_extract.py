"""千问文件理解日程提取接口（Java 后端调用）。接收文件 base64，交给 qwen-doc-turbo。"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..services.schedule_extract import extract_schedules_from_file

router = APIRouter()


class ExtractBody(BaseModel):
    task_id: str = ""
    filename: str = ""
    filetype: str = ""
    base64: str = ""


@router.post("/schedule/extract")
def schedule_extract(body: ExtractBody):
    try:
        items = extract_schedules_from_file(body.task_id, body.filename, body.filetype, body.base64)
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LLM 解析失败：{exc}")
    return {"items": items}
