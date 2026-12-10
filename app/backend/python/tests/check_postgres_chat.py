"""Run AI HTTP/SSE and retry checks against an explicitly selected local test DB.

Requires an initialized PostgreSQL database whose name ends in ``_test``. Uses
synthetic rows and removes only rows created by this script. Set
TEST_ADMIN_DATABASE_URL to the same database using an owner account to exercise
the application with a restricted DATABASE_URL.
"""
from __future__ import annotations

import os
import subprocess
import sys
import time
import uuid
from pathlib import Path
from urllib.parse import urlparse
from unittest.mock import patch

# Allow ``python tests/check_postgres_chat.py`` from the module directory (as
# the CI job does) without relying on an editable install or PYTHONPATH.
_MODULE_ROOT = str(Path(__file__).resolve().parents[1])
if _MODULE_ROOT not in sys.path:
    sys.path.insert(0, _MODULE_ROOT)

# libpq 会优先采用这些环境变量，可能把连接重定向到 URL 校验之外的主机或库。
_REDIRECTING_LIBPQ_ENV = (
    "PGHOSTADDR", "PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD",
    "PGSERVICE", "PGSERVICEFILE", "PGOPTIONS", "PGCONNECT_TIMEOUT",
)


def reject_libpq_environment_override() -> None:
    present = [name for name in _REDIRECTING_LIBPQ_ENV if os.environ.get(name)]
    if present:
        raise SystemExit(
            "Refusing to run with libpq environment overrides that can redirect the connection: "
            + ", ".join(present) + "; unset them and pass the target only through the URLs"
        )


url = os.environ.get("DATABASE_URL", "")
admin_url = os.environ.get("TEST_ADMIN_DATABASE_URL", url)

def test_database(value: str):
    parsed = urlparse(value.replace("postgresql+psycopg://", "postgresql://", 1))
    if (parsed.scheme != "postgresql" or parsed.hostname not in {"localhost", "127.0.0.1", "::1"}
            or not parsed.path.lstrip("/").endswith("_test") or parsed.query or parsed.fragment):
        raise SystemExit("Database URLs must point to a local PostgreSQL database ending in _test, without query parameters or fragments")
    return parsed

reject_libpq_environment_override()
parsed = test_database(url)
admin_parsed = test_database(admin_url)
if (parsed.hostname, parsed.port or 5432, parsed.path) != (admin_parsed.hostname, admin_parsed.port or 5432, admin_parsed.path):
    raise SystemExit("DATABASE_URL and TEST_ADMIN_DATABASE_URL must identify the same database")

os.environ["AI_CHAT_ENABLED"] = "true"
os.environ["DASHSCOPE_API_KEY"] = "test-provider-key"
os.environ.setdefault("APP_ENV", "test")

import jwt
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.agent.contracts import ContentDelta, ToolCallEvent
from app.agent.streaming import ChatStreamingService
from app.config import settings
from app.database import engine
from app.main import create_app
from app.services import chat_lease

admin_engine = create_engine(admin_url) if admin_url != url else engine


class FakeRunner:
    def __init__(self):
        self.call_id = uuid.uuid4().hex

    async def invoke(self, request):
        return "reply one"

    async def stream(self, request):
        yield ToolCallEvent(self.call_id, "search", "started", input={"q": "example"})
        yield ToolCallEvent(self.call_id, "search", "completed", output="found")
        yield ContentDelta("reply two")


def assert_other_process_lock(user: int, conversation: int, expected: str) -> None:
    code = """
import sys
from fastapi import HTTPException
from app.services.chat_lease import acquire
try:
    lease = acquire(int(sys.argv[1]), int(sys.argv[2]))
except HTTPException as exc:
    if exc.status_code != 409:
        raise
    print('conflict')
else:
    lease.close()
    print('acquired')
"""
    child_env = os.environ.copy()
    child_env.pop("TEST_ADMIN_DATABASE_URL", None)
    result = subprocess.run(
        [sys.executable, "-c", code, str(user), str(conversation)],
        env=child_env, capture_output=True, text=True, timeout=20, check=True,
    )
    assert result.stdout.strip() == expected, result.stdout


def main() -> None:
    phone = "9" + str(uuid.uuid4().int % 10**10).zfill(10)
    with admin_engine.begin() as connection:
        user = connection.execute(text("INSERT INTO users(phone,disabled,created_at) VALUES (:phone,false,now()) RETURNING id"), {"phone": phone}).scalar_one()
    token = jwt.encode({"sub": str(user), "type": "user", "iat": int(time.time()), "exp": int(time.time()) + 3600}, settings.jwt_secret, algorithm="HS256")
    headers = {"Authorization": "Bearer " + token}
    try:
        with TestClient(create_app(ai_enabled=True)) as client:
            created = client.post("/ai/conversations", headers=headers)
            assert created.status_code == 200, created.text
            conversation = created.json()["id"]
            first = {"conversation_id": conversation, "message": "first", "request_id": "one"}
            runner = FakeRunner()
            with patch("app.routers.chat._agent_runner", return_value=runner), patch("app.routers.chat._streaming_service", return_value=ChatStreamingService(runner)):
                response = client.post("/ai/chat", headers=headers, json=first)
                assert response.status_code == 200 and response.json()["reply"] == "reply one", response.text
                replay = client.post("/ai/chat", headers=headers, json=first)
                assert replay.status_code == 200 and replay.json()["reply"] == "reply one", replay.text
                lease = chat_lease.acquire(user, conversation)
                try:
                    assert client.post("/ai/chat/stream", headers=headers, json=first).status_code == 409
                    assert_other_process_lock(user, conversation, "conflict")
                finally:
                    lease.close()
                assert_other_process_lock(user, conversation, "acquired")
                streamed = client.post("/ai/chat/stream", headers=headers, json={"conversation_id": conversation, "message": "second", "request_id": "two"})
                assert streamed.status_code == 200 and "event: complete" in streamed.text and "reply two" in streamed.text, streamed.text
            messages = client.get(f"/ai/conversations/{conversation}/messages", headers=headers)
            assert [row["content"] for row in messages.json()] == ["first", "reply one", "second", "reply two"], messages.text
            audits = client.get(f"/ai/conversations/{conversation}/tool-call-audits", headers=headers)
            assert audits.status_code == 200 and len(audits.json()) == 1 and audits.json()[0]["status"] == "completed", audits.text
            assert client.delete(f"/ai/conversations/{conversation}", headers=headers).status_code == 200

            interrupted = client.post("/ai/conversations", headers=headers).json()["id"]
            original_acquire = chat_lease.acquire
            current_lease = []
            def capture_lease(user_id, conversation_id):
                lease = original_acquire(user_id, conversation_id)
                current_lease.append(lease)
                return lease

            class InterruptedRunner:
                async def stream(self, request):
                    with admin_engine.begin() as connection:
                        connection.execute(text("SELECT pg_terminate_backend(:pid)"), {"pid": current_lease[0]._backend_pid})
                    yield ToolCallEvent(uuid.uuid4().hex, "search", "started")
                    yield ContentDelta("stale reply")

            with patch("app.routers.chat.chat_lease.acquire", side_effect=capture_lease), patch("app.routers.chat._streaming_service", return_value=ChatStreamingService(InterruptedRunner())):
                failed = client.post("/ai/chat/stream", headers=headers, json={"conversation_id": interrupted, "message": "third", "request_id": "three"})
            assert "event: error" in failed.text and "stale reply" not in failed.text, failed.text
            after_failure = client.get(f"/ai/conversations/{interrupted}/messages", headers=headers)
            assert [row["content"] for row in after_failure.json()] == ["third"], after_failure.text
            assert client.get(f"/ai/conversations/{interrupted}/tool-call-audits", headers=headers).json() == []
            with patch("app.routers.chat._agent_runner", return_value=FakeRunner()):
                retried = client.post("/ai/chat", headers=headers, json={"conversation_id": interrupted, "message": "third", "request_id": "three"})
            assert retried.status_code == 200 and retried.json()["reply"] == "reply one", retried.text
            final_messages = client.get(f"/ai/conversations/{interrupted}/messages", headers=headers)
            assert [row["content"] for row in final_messages.json()] == ["third", "reply one"], final_messages.text

            # Java account-level token version markers share the revocation
            # ledger; this exercises the real split_part(..., ':', 3) path and
            # confirms the restricted role can read it.
            with admin_engine.begin() as connection:
                connection.execute(text(
                    "INSERT INTO revoked_user_tokens(token_hash,expires_at) "
                    "VALUES (:token_hash, now() + interval '2 days')"
                ), {"token_hash": f"uv:{user}:1"})
            assert client.get("/ai/conversations", headers=headers).status_code == 401
            versioned = jwt.encode({
                "sub": str(user), "type": "user", "ver": 1,
                "iat": int(time.time()), "exp": int(time.time()) + 3600,
            }, settings.jwt_secret, algorithm="HS256")
            assert client.get(
                "/ai/conversations", headers={"Authorization": "Bearer " + versioned}
            ).status_code == 200
        print("PostgreSQL AI HTTP, SSE, retry, concurrency and token-version checks passed")
    finally:
        with admin_engine.begin() as connection:
            connection.execute(text("DELETE FROM revoked_user_tokens WHERE token_hash LIKE :prefix"), {"prefix": f"uv:{user}:%"})
            connection.execute(text("DELETE FROM agent_tool_call_audits WHERE user_id=:user"), {"user": user})
            connection.execute(text("DELETE FROM chat_messages WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE user_id=:user)"), {"user": user})
            connection.execute(text("DELETE FROM chat_conversations WHERE user_id=:user"), {"user": user})
            connection.execute(text("DELETE FROM users WHERE id=:user"), {"user": user})
        engine.dispose()
        if admin_engine is not engine:
            admin_engine.dispose()


if __name__ == "__main__":
    main()
