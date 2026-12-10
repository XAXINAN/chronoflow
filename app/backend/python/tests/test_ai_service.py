from __future__ import annotations

import hashlib
from contextlib import closing
import json
import os
import sqlite3
import tempfile
import time
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

_tmp = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = "sqlite:///" + str(Path(_tmp.name) / "ai-test.db")
os.environ["APP_ENV"] = "test"
os.environ["JWT_SECRET"] = "ai-only-test-jwt-secret-with-more-than-32-chars"
os.environ["AI_CHAT_ENABLED"] = "false"
os.environ["DASHSCOPE_API_KEY"] = ""

import jwt
from fastapi.testclient import TestClient
from sqlalchemy import event, text

with closing(sqlite3.connect(Path(_tmp.name) / "ai-test.db")) as connection:
    connection.executescript((Path(__file__).parent / "sqlite-test-schema.sql").read_text())

from app.config import Settings, settings
from app.database import SessionLocal, engine
from app.main import app, create_app
from app.models import ChatConversation, ChatMessage, RevokedUserToken


class AiServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.disabled_client = TestClient(app)
        cls.ai_client = TestClient(create_app(ai_enabled=True))
        with SessionLocal.begin() as db:
            cls.user_id = db.execute(text(
                "INSERT INTO users(phone, disabled, created_at) VALUES ('13800138001', false, CURRENT_TIMESTAMP) RETURNING id"
            )).scalar_one()
            cls.other_user_id = db.execute(text(
                "INSERT INTO users(phone, disabled, created_at) VALUES ('13800138002', false, CURRENT_TIMESTAMP) RETURNING id"
            )).scalar_one()

    @classmethod
    def tearDownClass(cls):
        cls.disabled_client.close()
        cls.ai_client.close()
        from app.database import engine

        engine.dispose()
        _tmp.cleanup()

    @staticmethod
    def token(user_id: int, **claims) -> str:
        payload = {
            "sub": str(user_id),
            "type": "user",
            "iat": int(time.time()),
            "exp": int(time.time()) + 3600,
            "jti": uuid.uuid4().hex,
        }
        payload.update(claims)
        return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")

    @staticmethod
    def headers(token: str) -> dict[str, str]:
        return {"Authorization": "Bearer " + token}

    def test_ai_is_off_by_default_and_health_is_available(self):
        self.assertEqual(self.disabled_client.get("/health").status_code, 200)
        self.assertEqual(self.disabled_client.get("/ready").status_code, 200)
        self.assertEqual(self.disabled_client.get("/ai/conversations").status_code, 404)
        self.assertEqual(self.disabled_client.get("/auth/me").status_code, 404)
        paths = self.ai_client.app.openapi()["paths"]
        self.assertIn("/ai/chat/stream", paths)
        self.assertIn("/ai/conversations/{conversation_id}/tool-call-audits", paths)
        self.assertNotIn("/todos", paths)
        self.assertEqual(self.ai_client.get("/openapi.json").status_code, 404)

    def test_production_cors_requires_explicit_https_origins(self):
        from pydantic import ValidationError

        valid = {"app_env": "production", "jwt_secret": "test-production-key-with-32-characters", "_env_file": None}
        for origins in ("", "*", "https://*.example.com", "http://example.com", "https://example.com/path",
                        "https://example.com?x=1", "https://example.com?", "https://example.com#", "https://user@example.com", "https://example.com:99999",
                        "https://example.com, http://localhost:5173"):
            with self.subTest(origins=origins), self.assertRaises(ValidationError):
                Settings(**valid, cors_origins=origins)
        config = Settings(**valid, cors_origins="https://example.com,https://console.example.com:8443")
        self.assertEqual(config.app_env, "production")

    def test_ai_cache_policy_does_not_break_cors_preflight(self):
        response = self.ai_client.options("/ai/conversations", headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["access-control-allow-origin"], "http://localhost:5173")
        self.assertEqual(response.headers["cache-control"], "no-store")

    def test_production_rejects_documented_jwt_placeholder(self):
        from pydantic import ValidationError

        example = Path(__file__).resolve().parents[4] / "infra/hangzhou/python.env.example"
        secret = next(line.partition("=")[2] for line in example.read_text().splitlines()
                      if line.startswith("JWT_SECRET="))
        with self.assertRaises(ValidationError):
            Settings(app_env="production", jwt_secret=secret, cors_origins="https://example.com", _env_file=None)

    def test_java_user_token_and_conversation_isolation(self):
        owner = self.token(self.user_id)
        other = self.token(self.other_user_id)
        created = self.ai_client.post("/ai/conversations", headers=self.headers(owner))
        self.assertEqual(created.status_code, 200, created.text)
        self.assertEqual(created.headers["cache-control"], "no-store")
        conversation_id = created.json()["id"]
        self.assertEqual(self.ai_client.get(
            f"/ai/conversations/{conversation_id}/messages", headers=self.headers(owner)
        ).json(), [])
        self.assertEqual(self.ai_client.get(
            f"/ai/conversations/{conversation_id}/messages", headers=self.headers(other)
        ).status_code, 404)
        self.assertEqual(self.ai_client.get(
            f"/ai/conversations/{conversation_id}/tool-call-audits", headers=self.headers(other)
        ).status_code, 404)
        self.assertEqual(self.ai_client.get(
            f"/ai/conversations/{conversation_id}/tool-call-audits", headers=self.headers(owner)
        ).json(), [])
        self.assertEqual(self.ai_client.delete(
            f"/ai/conversations/{conversation_id}", headers=self.headers(owner)
        ).json(), {"ok": True})

    def test_conversation_list_counts_messages_without_loading_each_history(self):
        with SessionLocal.begin() as db:
            conversations = [ChatConversation(user_id=self.user_id, title=f"列表测试{i}") for i in range(3)]
            db.add_all(conversations)
            db.flush()
            ids = [conversation.id for conversation in conversations]
            for conversation in conversations:
                db.add_all([
                    ChatMessage(conversation_id=conversation.id, role="user", content="问题"),
                    ChatMessage(conversation_id=conversation.id, role="assistant", content="回答"),
                ])

        statements = []
        def capture(_conn, _cursor, statement, _parameters, _context, _many):
            if statement.lstrip().upper().startswith("SELECT"):
                statements.append(statement)

        event.listen(engine, "before_cursor_execute", capture)
        try:
            response = self.ai_client.get("/ai/conversations", headers=self.headers(self.token(self.user_id)))
        finally:
            event.remove(engine, "before_cursor_execute", capture)
        self.assertEqual(response.status_code, 200, response.text)
        items = {item["id"]: item for item in response.json()}
        self.assertTrue(all(items[item_id]["message_count"] == 2 for item_id in ids))
        # Identity, revocation and list each use one query, regardless of list size.
        self.assertEqual(len(statements), 3, statements)

    def test_conversation_list_shows_unanswered_messages_only_to_owner(self):
        with SessionLocal.begin() as db:
            pending = ChatConversation(user_id=self.user_id, title="未完成")
            empty = ChatConversation(user_id=self.user_id, title="空会话")
            other = ChatConversation(user_id=self.other_user_id, title="其他用户")
            db.add_all([pending, empty, other])
            db.flush()
            pending_id, empty_id, other_id = pending.id, empty.id, other.id
            db.add_all([
                ChatMessage(conversation_id=pending_id, role="user", content="已保存的问题"),
                ChatMessage(conversation_id=other_id, role="user", content="其他用户的问题"),
            ])

        response = self.ai_client.get("/ai/conversations", headers=self.headers(self.token(self.user_id)))
        self.assertEqual(response.status_code, 200, response.text)
        items = {item["id"]: item for item in response.json()}
        self.assertEqual(items[pending_id]["message_count"], 1)
        self.assertNotIn(empty_id, items)
        self.assertNotIn(other_id, items)
        history = self.ai_client.get(
            f"/ai/conversations/{pending_id}/messages", headers=self.headers(self.token(self.user_id))
        )
        self.assertEqual(history.status_code, 200, history.text)
        self.assertEqual(history.json()[0]["content"], "已保存的问题")

    def test_legacy_and_typed_user_tokens_are_accepted(self):
        legacy = jwt.encode({"sub": str(self.user_id), "exp": int(time.time()) + 3600},
                            settings.jwt_secret, algorithm="HS256")
        for token in (legacy, self.token(self.user_id)):
            response = self.ai_client.get("/ai/conversations", headers=self.headers(token))
            self.assertEqual(response.status_code, 200, response.text)

    def test_wrong_type_expired_revoked_and_disabled_tokens(self):
        lookup = self.token(self.user_id, type="join_lookup")
        admin = self.token(self.user_id, type="admin")
        expired = self.token(self.user_id, exp=int(time.time()) - 1)
        rejected = self.ai_client.get("/ai/conversations", headers=self.headers(lookup))
        self.assertEqual(rejected.status_code, 401)
        self.assertEqual(rejected.headers["cache-control"], "no-store")
        self.assertEqual(self.ai_client.get("/ai/conversations", headers=self.headers(admin)).status_code, 401)
        self.assertEqual(self.ai_client.get("/ai/conversations", headers=self.headers(expired)).status_code, 401)

        revoked = self.token(self.user_id)
        digest = hashlib.sha256(revoked.encode()).hexdigest()
        with SessionLocal.begin() as db:
            db.add(RevokedUserToken(token_hash=digest, expires_at=datetime.now(timezone.utc) + timedelta(hours=1)))
        self.assertEqual(self.ai_client.get("/ai/conversations", headers=self.headers(revoked)).status_code, 401)

        with SessionLocal.begin() as db:
            db.execute(text("UPDATE users SET disabled = true WHERE id = :id"), {"id": self.user_id})
        try:
            self.assertEqual(self.ai_client.get(
                "/ai/conversations", headers=self.headers(self.token(self.user_id))
            ).status_code, 403)
        finally:
            with SessionLocal.begin() as db:
                db.execute(text("UPDATE users SET disabled = false WHERE id = :id"), {"id": self.user_id})

    def test_unconfigured_chat_does_not_save_messages(self):
        headers = self.headers(self.token(self.user_id))
        created = self.ai_client.post("/ai/conversations", headers=headers)
        conversation_id = created.json()["id"]
        for path in ("/ai/chat", "/ai/chat/stream"):
            response = self.ai_client.post(path, headers=headers, json={"message": "hello", "conversation_id": conversation_id})
            self.assertEqual(response.status_code, 503)
        messages = self.ai_client.get(f"/ai/conversations/{conversation_id}/messages", headers=headers)
        self.assertEqual(messages.json(), [])

    def test_tool_call_collision_cannot_modify_another_conversation(self):
        from app.agent.runner import ToolCallEvent
        from app.services.agent_audit import persist_tool_call
        from app.models import AgentToolCallAudit
        from sqlalchemy import select

        owner = self.headers(self.token(self.user_id))
        other = self.headers(self.token(self.other_user_id))
        first = self.ai_client.post("/ai/conversations", headers=owner).json()["id"]
        second = self.ai_client.post("/ai/conversations", headers=other).json()["id"]
        call_id = uuid.uuid4().hex
        persist_tool_call(self.user_id, first, ToolCallEvent(call_id, "search", "started"))
        with self.assertRaises(ValueError):
            persist_tool_call(self.other_user_id, second, ToolCallEvent(call_id, "search", "completed", output="other"))
        with SessionLocal() as db:
            audit = db.scalar(select(AgentToolCallAudit).where(AgentToolCallAudit.call_id == call_id))
            self.assertEqual(audit.user_id, self.user_id)
            self.assertEqual(audit.status, "started")
            self.assertIsNone(audit.result_summary)

    def test_tool_credentials_are_redacted_from_stream_and_audit(self):
        from app.agent.runner import ContentDelta, ToolCallEvent
        from app.agent.streaming import ChatStreamingService
        from app.services.agent_audit import redact_summary
        from app.models import AgentToolCallAudit
        from sqlalchemy import select

        secrets = ["plain-password", "nested-secret", "sk-example-token", "bearer-secret"]
        call_id = uuid.uuid4().hex
        class Runner:
            async def stream(self, request):
                yield ToolCallEvent(call_id, "example", "started", input={"password": secrets[0], "query": "hello"})
                yield ToolCallEvent(call_id, "example", "completed", output={"nested": [{"api_key": secrets[1]}], "text": secrets[2], "header": "Bearer " + secrets[3]})
                yield ContentDelta("finished")

        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        settings.dashscope_api_key = "test-only"
        try:
            with patch("app.routers.chat._streaming_service", return_value=ChatStreamingService(Runner())):
                response = self.ai_client.post("/ai/chat/stream", headers=headers, json={"message": "hello", "conversation_id": conversation_id})
            self.assertIn("event: complete", response.text)
            audits = self.ai_client.get(f"/ai/conversations/{conversation_id}/tool-call-audits", headers=headers)
            with SessionLocal() as db:
                row = db.scalar(select(AgentToolCallAudit).where(AgentToolCallAudit.call_id == call_id))
                persisted = json.dumps({"arguments": row.arguments, "result": row.result_summary})
            combined = response.text + audits.text + persisted
            for secret in secrets:
                self.assertNotIn(secret, combined)
            self.assertIn("[redacted]", combined)
            self.assertIn("hello", combined)
            self.assertNotIn("legacy-secret", redact_summary('{"api_key":"legacy-secret'))
            self.assertNotIn("legacy-secret", redact_summary('{"api_key":"legacy-secret"}'))
        finally:
            settings.dashscope_api_key = ""

    def test_retry_reuses_user_message_and_completed_reply(self):
        from app.models import ChatMessage
        class FakeStream:
            async def stream_message(self, **kwargs):
                yield 'event: error\ndata: {"error":{"message":"failed"}}\n\n'
        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        body = {"message": "retry me", "conversation_id": conversation_id, "request_id": "retry-1"}
        settings.dashscope_api_key = "test-only"
        try:
            with patch("app.routers.chat._streaming_service", return_value=FakeStream()):
                response = self.ai_client.post("/ai/chat/stream", headers=headers, json=body)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers["cache-control"], "no-store")
                self.assertEqual(self.ai_client.post("/ai/chat/stream", headers=headers, json=body).status_code, 200)
            messages = self.ai_client.get(f"/ai/conversations/{conversation_id}/messages", headers=headers).json()
            self.assertEqual([m["content"] for m in messages], ["retry me"])
            with SessionLocal.begin() as db:
                db.add(ChatMessage(conversation_id=conversation_id, role="assistant", content="finished"))
            replay = self.ai_client.post("/ai/chat/stream", headers=headers, json=body)
            self.assertIn("finished", replay.text)
            self.assertIn("event: complete", replay.text)
            self.assertEqual(replay.headers["cache-control"], "no-store")
            self.assertEqual(self.ai_client.post("/ai/chat/stream", headers=headers, json={**body, "message": "different"}).status_code, 409)
        finally:
            settings.dashscope_api_key = ""

    def test_concurrent_generation_is_rejected_and_lease_can_be_reused(self):
        from app.services import chat_lease
        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        settings.dashscope_api_key = "test-only"
        lease = chat_lease.acquire(self.user_id, conversation_id)
        try:
            body = {"message": "hello", "conversation_id": conversation_id, "request_id": "one"}
            for path in ("/ai/chat", "/ai/chat/stream"):
                self.assertEqual(self.ai_client.post(path, headers=headers, json=body).status_code, 409)
            self.assertEqual(self.ai_client.get(f"/ai/conversations/{conversation_id}/messages", headers=headers).json(), [])
        finally:
            lease.close()
            settings.dashscope_api_key = ""
        replacement = chat_lease.acquire(self.user_id, conversation_id)
        replacement.close()
        with self.assertRaises(RuntimeError):
            replacement.session()

    def test_prepare_failure_releases_conversation_lease(self):
        from app.services import chat_lease

        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        settings.dashscope_api_key = "test-only"
        try:
            with patch("app.routers.chat.chat_service.prepare_chat", side_effect=RuntimeError("failure")):
                with self.assertRaises(RuntimeError):
                    self.ai_client.post("/ai/chat/stream", headers=headers, json={
                        "message": "hello", "conversation_id": conversation_id,
                    })
            lease = chat_lease.acquire(self.user_id, conversation_id)
            lease.close()
        finally:
            settings.dashscope_api_key = ""

    def test_stream_lease_is_released_if_sending_headers_fails(self):
        import asyncio
        from app.routers.chat import _LeasedStreamingResponse

        class Lease:
            closed = False
            def close(self):
                self.closed = True

        async def run():
            lease = Lease()
            async def events():
                yield "data: test\n\n"
            async def receive():
                await asyncio.Future()
            async def send(_message):
                raise RuntimeError("client disconnected")
            response = _LeasedStreamingResponse(events(), lease=lease)
            try:
                await response({"type": "http", "asgi": {"spec_version": "2.4"}}, receive, send)
            except BaseException:
                pass
            self.assertTrue(lease.closed)
        asyncio.run(run())

    def test_provider_failures_do_not_log_or_return_exception_contents(self):
        from app.agent.streaming import ChatStreamingService

        secret = "sensitive-provider-error-content"
        class FailingRunner:
            async def invoke(self, request):
                raise RuntimeError(secret)
            async def stream(self, request):
                raise RuntimeError(secret)
                yield  # makes this an async generator

        headers = self.headers(self.token(self.user_id))
        runner = FailingRunner()
        settings.dashscope_api_key = "test-only"
        try:
            with patch("app.routers.chat._agent_runner", return_value=runner), \
                 patch("app.routers.chat._streaming_service", return_value=ChatStreamingService(runner)), \
                 self.assertLogs(level="ERROR") as captured:
                normal = self.ai_client.post("/ai/chat", headers=headers, json={"message": "hello"})
                stream = self.ai_client.post("/ai/chat/stream", headers=headers, json={"message": "hello"})
            self.assertEqual(normal.status_code, 502)
            self.assertIn("event: error", stream.text)
            self.assertNotIn(secret, normal.text + stream.text + " ".join(captured.output))
            self.assertTrue(any("RuntimeError" in line for line in captured.output))
        finally:
            settings.dashscope_api_key = ""

    def test_streaming_response_keeps_sse_contract_without_provider(self):
        class FakeStream:
            async def stream_message(self, **kwargs):
                yield 'event: content.delta\ndata: {"delta":"hello"}\n\n'

        settings.dashscope_api_key = "test-only-not-a-provider-key"
        with patch("app.routers.chat._streaming_service", return_value=FakeStream()):
            response = self.ai_client.post(
                "/ai/chat/stream",
                headers=self.headers(self.token(self.user_id)),
                json={"message": "hello"},
            )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.headers["content-type"].startswith("text/event-stream"))
        self.assertEqual(response.headers["x-accel-buffering"], "no")
        self.assertIn("event: content.delta", response.text)
        settings.dashscope_api_key = ""


if __name__ == "__main__":
    unittest.main()
