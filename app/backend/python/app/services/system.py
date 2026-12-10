from __future__ import annotations

import logging

from fastapi import HTTPException
from sqlalchemy import text


def readiness():
    from ..database import engine

    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
            # Verify the tables and columns the restricted AI role needs.
            for query in (
                "SELECT id, disabled FROM users WHERE 1=0",
                "SELECT token_hash, expires_at FROM revoked_user_tokens WHERE 1=0",
                "SELECT id FROM chat_conversations WHERE 1=0",
                "SELECT id FROM chat_messages WHERE 1=0",
                "SELECT id FROM agent_tool_call_audits WHERE 1=0",
            ):
                connection.execute(text(query))
        database_ok = True
    except HTTPException:
        raise
    except Exception as exc:
        logging.error("AI database readiness check failed (%s)", type(exc).__name__)
        database_ok = False
    if not database_ok:
        raise HTTPException(status_code=503, detail={"status": "degraded", "postgresql": {"ok": False}})
    return {"status": "ok", "postgresql": {"ok": True}}
