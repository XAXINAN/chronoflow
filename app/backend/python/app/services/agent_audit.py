"""Authorization and response construction for agent tool audits."""
import json
import re
from datetime import datetime, timezone

from ..agent.contracts import ToolCallEvent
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
    "cookie", "setcookie", "xapikey", "xauthtoken", "xaccesstoken", "proxyauthorization",
})
_SECRET_VALUE = re.compile(r"(?:\bBearer\s+[A-Za-z0-9._~+/=-]+|\bsk-[A-Za-z0-9_-]+|\bAKID[A-Za-z0-9]+)", re.IGNORECASE)
_BASIC_AUTH = re.compile(r"(\b(?:proxy-)?authorization\s*[:=]\s*)basic\s+[A-Za-z0-9+/=_-]+", re.IGNORECASE)
_SECRET_ASSIGNMENT = re.compile(
    r'''(\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|passwd|client[_-]?secret|access[_-]?key[_-]?secret|secret)["']?\s*[:=]\s*)(?:"[^"]*"?|'[^']*'?|[^\s&,;]+)''',
    re.IGNORECASE,
)
# Cookie headers are plain text far more often than structured JSON. Redact the
# whole header value only when it starts a header line and really looks like one
# or more cookie pairs, so ordinary prose such as "Cookie: chocolate chip" is
# left untouched.
_COOKIE_HEADER = re.compile(r"(?im)^([ \t]*(?:set-)?cookie[ \t]*:[ \t]*)([^\r\n]*)")
_COOKIE_PAIR = re.compile(r"^[^\s=;]+=[^;\r\n]*(?:;\s*[^=;\r\n]+(?:=[^;\r\n]*)?)*\s*$")


def _redact_cookie_header(match: re.Match[str]) -> str:
    value = match.group(2).strip()
    if not value or "=" not in value or _COOKIE_PAIR.match(value) is None:
        return match.group(0)
    return match.group(1) + "[redacted]"


def serialized_size(value: object, limit: int | None = None) -> int:
    """Estimate the JSON UTF-8 byte size of ``value`` without serializing it.

    Oversized nested values are detected by walking the object graph and
    stopping as soon as ``limit`` is exceeded, so a huge string is never copied
    into one serialized buffer just to measure it.
    """
    total = 0
    stack: list[object] = [value]
    while stack:
        item = stack.pop()
        if isinstance(item, str):
            total += len(item.encode("utf-8")) + 2
        elif item is None:
            total += 4
        elif isinstance(item, bool):
            total += 4 if item is False else 5
        elif isinstance(item, (int, float)):
            total += len(str(item))
        elif isinstance(item, dict):
            total += 2
            for key, child in item.items():
                total += len(str(key).encode("utf-8")) + 4
                stack.append(child)
        elif isinstance(item, (list, tuple, set)):
            total += 2 + max(0, len(item) - 1)
            stack.extend(item)
        elif isinstance(item, (bytes, bytearray)):
            total += len(item) * 2 + 2
        else:
            total += len(str(item).encode("utf-8")) + 2
        if limit is not None and total > limit:
            return total
    return total


def bounded_value(value: object, max_bytes: int) -> object:
    """Replace a tool payload that exceeds the byte budget with a safe marker.

    The size check uses an incremental encoder so an oversized payload is not
    first materialized as one huge string.
    """
    if value is None:
        return None
    size = serialized_size(value, max_bytes)
    if size <= max_bytes:
        return value
    return {"truncated": True, "originalBytesAtLeast": size}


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
            item = _BASIC_AUTH.sub(r"\1[redacted]", item)
            item = _COOKIE_HEADER.sub(_redact_cookie_header, item)
            return _SECRET_ASSIGNMENT.sub(r"\1[redacted]", _SECRET_VALUE.sub("[redacted]", item))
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
