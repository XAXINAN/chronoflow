"""Database queries for per-conversation tool audit records."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import AgentToolCallAudit


def list_for_conversation(db: Session, user_id: int, conversation_id: int) -> list[AgentToolCallAudit]:
    return list(db.scalars(select(AgentToolCallAudit).where(
        AgentToolCallAudit.conversation_id == conversation_id,
        AgentToolCallAudit.user_id == user_id,
    ).order_by(AgentToolCallAudit.started_at)).all())


def find_by_call_id(db: Session, call_id: str) -> AgentToolCallAudit | None:
    return db.scalar(select(AgentToolCallAudit).where(AgentToolCallAudit.call_id == call_id))
