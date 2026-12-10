"""Run AI HTTP/SSE and retry checks against an explicitly selected local test DB.

Requires an initialized PostgreSQL database whose name ends in ``_test``. Uses
synthetic rows and removes only rows created by this script.
"""
from __future__ import annotations

import os
import time
import uuid
from urllib.parse import urlparse
from unittest.mock import patch

url = os.environ.get("DATABASE_URL", "")
parsed = urlparse(url.replace("postgresql+psycopg://", "postgresql://", 1))
if parsed.scheme != "postgresql" or parsed.hostname not in {"localhost", "127.0.0.1", "::1"} or not parsed.path.lstrip("/").endswith("_test"):
    raise SystemExit("DATABASE_URL must point to a local PostgreSQL database ending in _test")

os.environ["AI_CHAT_ENABLED"] = "true"
os.environ["DASHSCOPE_API_KEY"] = "test-provider-key"
os.environ.setdefault("APP_ENV", "test")

import jwt
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.agent.runner import ContentDelta, ToolCallEvent
from app.agent.streaming import ChatStreamingService
from app.config import settings
from app.database import engine
from app.main import create_app
from app.services import chat_lease


class FakeRunner:
    def __init__(self):
        self.call_id = uuid.uuid4().hex

    async def invoke(self, request):
        return "reply one"

    async def stream(self, request):
        yield ToolCallEvent(self.call_id, "search", "started", input={"q": "example"})
        yield ToolCallEvent(self.call_id, "search", "completed", output="found")
        yield ContentDelta("reply two")


def main() -> None:
    phone = "9" + str(uuid.uuid4().int % 10**10).zfill(10)
    with engine.begin() as connection:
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
                finally:
                    lease.close()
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
                    with engine.begin() as connection:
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
        print("PostgreSQL AI HTTP, SSE, retry and concurrency checks passed")
    finally:
        with engine.begin() as connection:
            connection.execute(text("DELETE FROM agent_tool_call_audits WHERE user_id=:user"), {"user": user})
            connection.execute(text("DELETE FROM chat_messages WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE user_id=:user)"), {"user": user})
            connection.execute(text("DELETE FROM chat_conversations WHERE user_id=:user"), {"user": user})
            connection.execute(text("DELETE FROM users WHERE id=:user"), {"user": user})
        engine.dispose()


if __name__ == "__main__":
    main()
