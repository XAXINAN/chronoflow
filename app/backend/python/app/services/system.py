from __future__ import annotations

import logging
from dataclasses import dataclass

from ..repositories import check_identity_tables


@dataclass(frozen=True)
class ReadinessResult:
    ok: bool
    payload: dict


def readiness() -> ReadinessResult:
    from ..database import engine

    try:
        check_identity_tables(engine)
    except Exception as exc:
        logging.error("AI database readiness check failed (%s)", type(exc).__name__)
        return ReadinessResult(False, {"status": "degraded", "postgresql": {"ok": False}})
    return ReadinessResult(True, {"status": "ok", "postgresql": {"ok": True}})
