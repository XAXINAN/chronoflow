from __future__ import annotations

from pydantic import BaseModel


class ErrorResponse(BaseModel):
    """JSON error envelope shared with the Java backend (``detail`` + stable ``code``)."""
    detail: str
    code: str | None = None
