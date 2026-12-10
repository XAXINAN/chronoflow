"""Authorization and response construction for agent tool audits."""
import json
import re
from datetime import datetime, timezone

from ..agent.runner import ToolCallEvent
from ..models import AgentToolCallAudit
from ..database import SessionLocal
from ..repositories import agent_audit as repository
from .chat import owned_conversation


def list_tool_call_audits(user_id: int, conversation_id: int) -> list[dict]:
    with SessionLocal() as db:
        owned_conversation(db, conversation_id, user_id)
        values = repository.list_for_conversation(db, user_id, conversation_id)
        return [{
            "id": item.call_id,
            "tool_name": item.tool_name,
            "status": item.status,
            "arguments": redact_sensitive(item.arguments),
            "result_summary": redact_summary(item.result_summary),
            "error_message": redact_summary(item.error_message),
            "started_at": item.started_at,
            "completed_at": item.completed_at,
            "duration_ms": item.duration_ms,
        } for item in values]


_SECRET_FIELDS = frozenset({
    "authorization", "password", "passwd", "secret", "clientsecret", "apikey",
    "token", "accesstoken", "refreshtoken", "accesskeysecret", "privatekey",
    "cookie", "setcookie",
})
_SECRET_VALUE = re.compile(r"(?:\bBearer\s+[A-Za-z0-9._~+/=-]+|\bsk-[A-Za-z0-9_-]+|\bAKID[A-Za-z0-9]+)", re.IGNORECASE)


def redact_sensitive(value: object) -> object:
    """Return a JSON-compatible copy with common credential fields and tokens masked."""
    def clean(item):
        if isinstance(item, dict):
            return {
                key: "[redacted]" if re.sub(r"[^a-z0-9]", "", key.lower()) in _SECRET_FIELDS else clean(child)
                for key, child in item.items()
            }
        if isinstance(item, list):
            return [clean(child) for child in item]
        if isinstance(item, str):
            try:
                embedded = json.loads(item)
            except ValueError:
                embedded = None
            if isinstance(embedded, (dict, list)):
                return json.dumps(clean(embedded), ensure_ascii=False)
            return _SECRET_VALUE.sub("[redacted]", item)
        return item

    return clean(json.loads(json.dumps(value, ensure_ascii=False, default=str)))


def redact_summary(value: str | None) -> str | None:
    if value is None:
        return None
    try:
        parsed = json.loads(value)
    except (ValueError, TypeError):
        # Historical summaries may have been truncated mid-JSON; do not expose
        # an unparseable fragment that could contain an unmasked field value.
        return "[redacted: unparseable audit summary]"
    return json.dumps(redact_sensitive(parsed), ensure_ascii=False)


def persist_tool_call(user_id: int, conversation_id: int, event: ToolCallEvent, lease=None) -> None:
    now = datetime.now(timezone.utc)
    with (lease.session() if lease is not None else SessionLocal()) as db:
        audit = repository.find_by_call_id(db, event.id)
        if audit is not None and (audit.user_id != user_id or audit.conversation_id != conversation_id):
            raise ValueError("Tool call ID belongs to a different conversation")
        output = redact_sensitive(event.output) if event.output is not None else None
        summary = json.dumps(output, ensure_ascii=False, default=str)[:2000] if output is not None else None
        if audit is None:
            db.add(AgentToolCallAudit(
                call_id=event.id,
                user_id=user_id,
                conversation_id=conversation_id,
                tool_name=event.name,
                status=event.status,
                arguments=redact_sensitive(event.input) if event.input is not None else {},
                result_summary=summary if event.status == "completed" else None,
                error_message=summary if event.status == "failed" else None,
                completed_at=now if event.status != "started" else None,
            ))
        else:
            audit.status = event.status
            audit.result_summary = summary if event.status == "completed" else audit.result_summary
            audit.error_message = summary if event.status == "failed" else audit.error_message
            audit.completed_at = now if event.status != "started" else None
            if event.status != "started":
                started_at = audit.started_at
                if started_at.tzinfo is None:
                    started_at = started_at.replace(tzinfo=timezone.utc)
                audit.duration_ms = max(0, int((now - started_at).total_seconds() * 1000))
            if event.input is not None:
                audit.arguments = redact_sensitive(event.input)
        db.commit()
