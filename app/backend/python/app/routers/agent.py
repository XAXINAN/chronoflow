from __future__ import annotations

from fastapi import APIRouter, Depends

from ..dependencies import AuthenticatedUser, user_from_token
from ..services import agent_audit

router = APIRouter(prefix="/ai")


@router.get("/conversations/{conversation_id}/tool-call-audits")
def list_tool_call_audits(conversation_id: int, user: AuthenticatedUser = Depends(user_from_token)):
    return agent_audit.list_tool_call_audits(user.id, conversation_id)
