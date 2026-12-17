from __future__ import annotations

import hashlib
import base64
from types import SimpleNamespace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from contextlib import closing
import json
import os
import shutil
import sqlite3
import subprocess
import tempfile
import time
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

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
        self.assertEqual(self.disabled_client.post("/ai/quick-entry", json={}).status_code, 401)
        self.assertEqual(self.disabled_client.get("/auth/me").status_code, 404)
        paths = self.ai_client.app.openapi()["paths"]
        self.assertIn("/ai/chat/stream", paths)
        self.assertIn("/ai/conversations/{conversation_id}/tool-call-audits", paths)
        self.assertNotIn("/todos", paths)
        self.assertEqual(self.ai_client.get("/openapi.json").status_code, 404)

    def test_quick_entry_accepts_text_and_image_when_chat_disabled(self):
        calls = []
        class Model:
            async def ainvoke(self, messages):
                calls.append(messages)
                return SimpleNamespace(content='{"title":"开会"}')
        body = {
            "kind": "event", "text": "明天下午", "local_now": "2026-12-17T12:00:00+08:00",
            "files": [{"name": "照片.png", "mime_type": "image/png", "data": base64.b64encode(b'\x89PNG\r\n\x1a\nexample').decode()}],
        }
        with patch('app.routers.quick_entry.llm_provider', return_value=SimpleNamespace(create_vision_model=lambda: Model())):
            response = self.disabled_client.post('/ai/quick-entry', headers=self.headers(self.token(self.user_id)), json=body)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['title'], '开会')
        self.assertEqual(response.headers['cache-control'], 'no-store')
        self.assertEqual(len(calls), 1)
        self.assertEqual([part['type'] for part in calls[0][0].content], ['text', 'image_url'])
        self.assertIn('明天下午', calls[0][0].content[0]['text'])

    def test_quick_entry_sends_combined_input_to_one_openai_request(self):
        requests = []
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass
            def do_POST(self):
                requests.append(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
                response = json.dumps({"id":"test", "object":"chat.completion", "created":0, "model":"test-vision", "choices":[{"index":0, "message":{"role":"assistant", "content":'{"title":"会议"}'}, "finish_reason":"stop"}]}).encode()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(response)))
                self.end_headers()
                self.wfile.write(response)
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        image = base64.b64encode(b'\x89PNG\r\n\x1a\nexample').decode()
        body = {"kind":"event", "text":"明天下午", "local_now":"2026-12-17T12:00:00+08:00", "files":[
            {"name":"通知.txt", "mime_type":"text/plain", "data":base64.b64encode('教室开会'.encode()).decode()},
            {"name":"照片.png", "mime_type":"image/png", "data":image},
        ]}
        try:
            with patch.object(settings, 'dashscope_api_key', 'local-test-key'), \
                 patch.object(settings, 'qwen_base_url', f'http://127.0.0.1:{server.server_port}/v1'), \
                 patch.object(settings, 'qwen_vision_model', 'test-vision'):
                response = self.disabled_client.post('/ai/quick-entry', headers=self.headers(self.token(self.user_id)), json=body)
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()['title'], '会议')
            self.assertEqual(len(requests), 1)
            parts = requests[0]['messages'][0]['content']
            self.assertEqual([part['type'] for part in parts], ['text', 'text', 'image_url'])
            self.assertIn('明天下午', parts[0]['text'])
            self.assertIn('教室开会', parts[1]['text'])
            self.assertEqual(parts[2]['image_url']['url'], 'data:image/png;base64,' + image)
        finally:
            server.shutdown()
            thread.join(timeout=5)
            server.server_close()

    def test_mcp_configuration_rejects_invalid_entries(self):
        from app.agent.configuration import load_backend_mcp_servers

        for value in ('[null]', '["bad"]', '[{"enabled":"false"}]'):
            with self.subTest(value=value), patch.object(settings, "agent_mcp_connections_json", value):
                with self.assertRaisesRegex(ValueError, "index 0"):
                    load_backend_mcp_servers()
        with patch.object(settings, "agent_mcp_connections_json", '[{"enabled":false}]'):
            self.assertEqual(load_backend_mcp_servers(), {})

    def test_explicit_missing_backend_skill_directory_is_rejected(self):
        from app.agent.configuration import load_backend_skills

        with tempfile.TemporaryDirectory() as directory:
            with patch.object(settings, "agent_skills_dir", str(Path(directory) / "missing")):
                with self.assertRaisesRegex(ValueError, "AGENT_SKILLS_DIR"):
                    load_backend_skills()

    def test_duplicate_backend_skill_names_are_rejected(self):
        from app.agent.configuration import load_backend_skills

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for folder in ("first", "second"):
                path = root / folder
                path.mkdir()
                (path / "SKILL.md").write_text("---\nname: same-skill\ndescription: test\n---\ncontent\n")
            with patch.object(settings, "agent_skills_dir", directory):
                with self.assertRaisesRegex(ValueError, "Duplicate backend Skill name"):
                    load_backend_skills()

    def test_unknown_environment_is_rejected(self):
        with self.assertRaises(ValueError):
            Settings(app_env="prodution", _env_file=None)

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

    def test_production_secret_length_is_measured_in_utf8_bytes(self):
        with self.assertRaises(ValueError):
            Settings(app_env="production", jwt_secret="密" * 10, cors_origins="https://example.com", _env_file=None)
        config = Settings(app_env="production", jwt_secret="密" * 11, cors_origins="https://example.com", _env_file=None)
        self.assertEqual(config.jwt_secret, "密" * 11)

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
        # Identity, token revocation, account token version and list each use
        # one query, regardless of list size.
        self.assertEqual(len(statements), 4, statements)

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

    def test_authentication_database_failure_is_unavailable_without_details(self):
        from sqlalchemy.exc import OperationalError

        failure = OperationalError("sensitive query", {}, Exception("sensitive database error"))
        with patch("sqlalchemy.orm.Session.execute", side_effect=failure):
            response = self.ai_client.get("/ai/conversations", headers=self.headers(self.token(self.user_id)))
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Authentication temporarily unavailable"})
        self.assertNotIn("sensitive", response.text)

    def test_user_id_outside_java_long_range_is_rejected_before_database_access(self):
        for subject in (str(1 << 63), str(-(1 << 63) - 1)):
            token = self.token(self.user_id, sub=subject)
            with patch("sqlalchemy.orm.Session.execute") as execute:
                response = self.ai_client.get("/ai/conversations", headers=self.headers(token))
            self.assertEqual(response.status_code, 401)
            execute.assert_not_called()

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
        from app.agent.contracts import ToolCallEvent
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
        from app.agent.contracts import ContentDelta, ToolCallEvent
        from app.agent.streaming import ChatStreamingService
        from app.services.agent_audit import redact_sensitive, redact_summary
        from app.models import AgentToolCallAudit
        from sqlalchemy import select

        secrets = ["plain-password", "nested-secret", "sk-example-token", "bearer-secret", "query-secret", "combo-secret", "truncated-secret", "header-key-secret", "basic-secret"]
        call_id = uuid.uuid4().hex
        class Runner:
            async def stream(self, request):
                yield ToolCallEvent(call_id, "example", "started", input={"password": secrets[0], "query": "hello"})
                yield ToolCallEvent(call_id, "example", "completed", output={"nested": [{"api_key": secrets[1]}], "text": secrets[2], "header": "Bearer " + secrets[3], "url": "https://example.com/?api_key=" + secrets[4] + "&q=ok", "combined": "token=Bearer " + secrets[5], "fragment": '{"password":"' + secrets[6], "headers": {"X-API-Key": secrets[7]}, "raw_header": "Authorization: Basic " + secrets[8]})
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
            self.assertNotIn("encoded-credential", redact_sensitive("Authorization=Basic encoded-credential"))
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

    def test_plain_cookie_headers_are_redacted_without_damaging_prose(self):
        from app.services.agent_audit import redact_sensitive

        secrets = ("example-sensitive-cookie", "one", "two", "structured-cookie")
        samples = (
            "Cookie: session=example-sensitive-cookie",
            "Set-Cookie: session=example-sensitive-cookie; Path=/; HttpOnly; SameSite=Lax",
            "GET / HTTP/1.1\r\nCookie: a=one; b=two\r\nAccept: */*",
        )
        for sample in samples:
            with self.subTest(sample=sample):
                redacted = redact_sensitive(sample)
                self.assertIn("[redacted]", redacted)
                for secret in secrets:
                    self.assertNotIn(secret, redacted)
        structured = {
            "headers": [{"Cookie": "session=structured-cookie"}],
            "raw": "Cookie: a=one; b=two",
            "list": ["Set-Cookie: a=one; b=two"],
        }
        dumped = json.dumps(redact_sensitive(structured), ensure_ascii=False)
        for secret in secrets:
            self.assertNotIn(secret, dumped)
        for prose in ("I enjoy cookies: chocolate chip.", "The word cookie: means a biscuit."):
            self.assertEqual(redact_sensitive(prose), prose)
        self.assertEqual(redact_sensitive("Cookie: not-a-pair"), "Cookie: not-a-pair")

    def test_conversation_and_message_history_pagination_is_stable(self):
        with SessionLocal.begin() as db:
            user_id = db.execute(text(
                "INSERT INTO users(phone, disabled, created_at) VALUES (:phone, false, CURRENT_TIMESTAMP) RETURNING id"
            ), {"phone": "139" + uuid.uuid4().hex[:8]}).scalar_one()
            conversations = [ChatConversation(user_id=user_id, title=f"分页测试{i}") for i in range(3)]
            db.add_all(conversations)
            db.flush()
            ids = [conversation.id for conversation in conversations]
            for index, conversation in enumerate(conversations):
                db.add_all([
                    ChatMessage(conversation_id=conversation.id, role="user" if offset % 2 == 0 else "assistant",
                                content=f"分页-{index}-{offset}")
                    for offset in range(4)
                ])

        headers = self.headers(self.token(user_id))
        first = self.ai_client.get("/ai/conversations", headers=headers, params={"limit": 2, "offset": 0})
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual([item["id"] for item in first.json()], [ids[2], ids[1]])
        second = self.ai_client.get("/ai/conversations", headers=headers, params={"limit": 2, "offset": 2})
        self.assertEqual([item["id"] for item in second.json()], [ids[0]])
        repeat = self.ai_client.get("/ai/conversations", headers=headers, params={"limit": 2, "offset": 0})
        self.assertEqual([item["id"] for item in repeat.json()], [ids[2], ids[1]])

        messages = self.ai_client.get(
            f"/ai/conversations/{ids[2]}/messages", headers=headers, params={"limit": 2, "offset": 1}
        )
        self.assertEqual(messages.status_code, 200, messages.text)
        self.assertEqual([item["content"] for item in messages.json()], ["分页-2-1", "分页-2-2"])
        self.assertEqual(self.ai_client.get(
            f"/ai/conversations/{ids[2]}/messages", headers=headers, params={"limit": 0}
        ).status_code, 422)

    def test_history_context_window_is_bounded_and_compacts_overflow(self):
        from app.models import ChatMessage
        from app.services import chat as chat_service

        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        with SessionLocal.begin() as db:
            db.add_all([
                ChatMessage(conversation_id=conversation_id, role="user" if index % 2 == 0 else "assistant",
                            content=f"旧消息-{index}")
                for index in range(6)
            ])

        captured = {}

        class Runner:
            async def invoke(self, request):
                captured["messages"] = list(request.messages)
                return "已压缩后的回复"

        settings.dashscope_api_key = "test-only"
        try:
            with patch.object(settings, "chat_history_context_limit", 4), \
                 patch("app.services.chat.summarize_compaction", new=AsyncMock(return_value="测试摘要")), \
                 patch("app.routers.chat._agent_runner", return_value=Runner()):
                response = self.ai_client.post(
                    "/ai/chat", headers=headers,
                    json={"message": "new turn", "conversation_id": conversation_id},
                )
        finally:
            settings.dashscope_api_key = ""
        self.assertEqual(response.status_code, 200, response.text)
        # The overflow window was compacted, so only the new candidate went to the model.
        self.assertEqual(len(captured["messages"]), 1)
        self.assertEqual(captured["messages"][0]["content"], "new turn")
        with SessionLocal() as db:
            conversation = db.get(ChatConversation, conversation_id)
            self.assertEqual(conversation.memory_summary, "测试摘要")
            self.assertEqual(conversation.compacted_message_count, 4)
            rows = db.query(ChatMessage).filter(ChatMessage.conversation_id == conversation_id).all()
            self.assertEqual([row.content for row in rows if row.role == "assistant"][-1], "已压缩后的回复")

    def test_blocking_database_units_run_off_the_event_loop(self):
        import asyncio
        from app.agent.contracts import ContentDelta, ToolCallEvent
        from app.agent.streaming import ChatStreamingService
        from app.services import agent_audit
        from app.services import chat as chat_service, chat_lease

        loop_states = []

        def assert_worker_thread():
            try:
                asyncio.get_running_loop()
            except RuntimeError:
                loop_states.append(True)
            else:
                loop_states.append(False)

        original_save = chat_service._save_assistant_message
        original_persist = agent_audit.persist_tool_call
        original_acquire = chat_lease.acquire

        def acquire(*args, **kwargs):
            assert_worker_thread()
            return original_acquire(*args, **kwargs)

        def save(*args, **kwargs):
            assert_worker_thread()
            return original_save(*args, **kwargs)

        def persist(*args, **kwargs):
            assert_worker_thread()
            return original_persist(*args, **kwargs)

        class Runner:
            async def invoke(self, request):
                return "reply"

            async def stream(self, request):
                yield ToolCallEvent(uuid.uuid4().hex, "example", "started")
                yield ContentDelta("done")

        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        settings.dashscope_api_key = "test-only"
        try:
            with patch("app.services.chat._save_assistant_message", side_effect=save), \
                 patch("app.services.agent_audit.persist_tool_call", side_effect=persist), \
                 patch("app.routers.chat.chat_lease.acquire", side_effect=acquire), \
                 patch("app.routers.chat._agent_runner", return_value=Runner()), \
                 patch("app.routers.chat._streaming_service", return_value=ChatStreamingService(Runner())):
                normal = self.ai_client.post(
                    "/ai/chat", headers=headers,
                    json={"message": "hello", "conversation_id": conversation_id},
                )
                streamed = self.ai_client.post(
                    "/ai/chat/stream", headers=headers,
                    json={"message": "hello again", "conversation_id": conversation_id},
                )
        finally:
            settings.dashscope_api_key = ""
        self.assertEqual(normal.status_code, 200, normal.text)
        self.assertEqual(streamed.status_code, 200, streamed.text)
        self.assertGreaterEqual(len(loop_states), 2)
        self.assertTrue(all(loop_states), loop_states)

    def test_memory_model_uses_configured_timeout_and_retries(self):
        from app.services import chat_memory

        chat_memory.memory_model.cache_clear()
        try:
            with patch.object(settings, "qwen_timeout_seconds", 9.5), \
                 patch.object(settings, "qwen_max_retries", 4), \
                 patch.object(settings, "dashscope_api_key", "test-only-key"):
                model = chat_memory.memory_model()
        finally:
            chat_memory.memory_model.cache_clear()
        self.assertEqual(model.request_timeout, 9.5)
        self.assertEqual(model.max_retries, 4)

    def test_mcp_http_is_rejected_in_production_without_explicit_allowlist(self):
        from app.agent.configuration import load_backend_mcp_servers

        http_url = '[{"name":"plain","url":"http://mcp.internal.example/sse"}]'
        https_url = '[{"name":"secure","url":"https://mcp.internal.example/sse"}]'
        with patch.object(settings, "app_env", "development"), \
             patch.object(settings, "agent_mcp_connections_json", http_url), \
             patch.object(settings, "agent_mcp_allow_insecure_hosts", ""):
            self.assertEqual(load_backend_mcp_servers()["mcp_0_plain"]["url"], "http://mcp.internal.example/sse")
        with patch.object(settings, "app_env", "production"), \
             patch.object(settings, "agent_mcp_connections_json", http_url), \
             patch.object(settings, "agent_mcp_allow_insecure_hosts", ""):
            with self.assertRaisesRegex(ValueError, "HTTPS"):
                load_backend_mcp_servers()
        with patch.object(settings, "app_env", "production"), \
             patch.object(settings, "agent_mcp_connections_json", http_url), \
             patch.object(settings, "agent_mcp_allow_insecure_hosts", "other.example"):
            with self.assertRaisesRegex(ValueError, "HTTPS"):
                load_backend_mcp_servers()
        with patch.object(settings, "app_env", "production"), \
             patch.object(settings, "agent_mcp_connections_json", http_url), \
             patch.object(settings, "agent_mcp_allow_insecure_hosts", "mcp.internal.example"):
            self.assertEqual(load_backend_mcp_servers()["mcp_0_plain"]["url"], "http://mcp.internal.example/sse")
        with patch.object(settings, "app_env", "production"), \
             patch.object(settings, "agent_mcp_connections_json", https_url), \
             patch.object(settings, "agent_mcp_allow_insecure_hosts", ""):
            self.assertIn("mcp_0_secure", load_backend_mcp_servers())

    def test_streaming_budget_truncates_content_and_bounds_tool_payloads(self):
        from app.agent.contracts import ContentDelta, ToolCallEvent
        from app.agent.streaming import ChatStreamingService
        from app.models import AgentToolCallAudit
        from sqlalchemy import select

        call_id = uuid.uuid4().hex
        large = "x" * 500

        class Runner:
            async def stream(self, request):
                yield ContentDelta("a" * 10)
                yield ContentDelta("b" * 10)
                yield ToolCallEvent(call_id, "search", "completed", output=large)

        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        settings.dashscope_api_key = "test-only"
        try:
            with patch.object(settings, "agent_stream_max_content_chars", 12), \
                 patch.object(settings, "agent_stream_max_tool_payload_bytes", 64), \
                 patch("app.routers.chat._streaming_service", return_value=ChatStreamingService(Runner())):
                response = self.ai_client.post(
                    "/ai/chat/stream", headers=headers,
                    json={"message": "hello", "conversation_id": conversation_id},
                )
        finally:
            settings.dashscope_api_key = ""
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("event: budget.limit", response.text)
        self.assertIn("event: complete", response.text)
        messages = self.ai_client.get(f"/ai/conversations/{conversation_id}/messages", headers=headers).json()
        assistant = [item for item in messages if item["role"] == "assistant"]
        self.assertEqual(len(assistant), 1)
        self.assertEqual(len(assistant[0]["content"]), 12)
        self.assertEqual(assistant[0]["content"], "a" * 10 + "b" * 2)
        with SessionLocal() as db:
            row = db.scalar(select(AgentToolCallAudit).where(AgentToolCallAudit.call_id == call_id))
            self.assertIn("truncated", row.result_summary)
            self.assertNotIn("x" * 100, response.text)

    def test_streaming_budget_aborts_on_too_many_tool_calls_and_releases_lease(self):
        from app.agent.contracts import ToolCallEvent
        from app.agent.streaming import ChatStreamingService
        from app.services import chat_lease

        class Runner:
            async def stream(self, request):
                for _ in range(3):
                    yield ToolCallEvent(uuid.uuid4().hex, "search", "started")

        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        settings.dashscope_api_key = "test-only"
        try:
            with patch.object(settings, "agent_stream_max_tool_calls", 2), \
                 patch("app.routers.chat._streaming_service", return_value=ChatStreamingService(Runner())):
                response = self.ai_client.post(
                    "/ai/chat/stream", headers=headers,
                    json={"message": "hello", "conversation_id": conversation_id},
                )
            messages = self.ai_client.get(f"/ai/conversations/{conversation_id}/messages", headers=headers).json()
            replacement = chat_lease.acquire(self.user_id, conversation_id)
            replacement.close()
        finally:
            settings.dashscope_api_key = ""
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("STREAM_BUDGET_EXCEEDED", response.text)
        self.assertEqual([item["content"] for item in messages], ["hello"])

    def test_stream_generator_releases_lease_when_aborted(self):
        import asyncio
        from app.agent.contracts import ContentDelta
        from app.agent.streaming import ChatStreamingService

        class Lease:
            closed = False

            def close(self):
                self.closed = True

        class Runner:
            async def stream(self, request):
                yield ContentDelta("first")
                yield ContentDelta("second")

        async def run():
            lease = Lease()
            generator = ChatStreamingService(Runner()).stream_message(
                user_id=self.user_id,
                conversation_id=1,
                messages=[],
                system_prompt="system",
                memory_system_prompt="system",
                skills=(),
                lease=lease,
            )
            first = await generator.__anext__()
            self.assertIn("content.delta", first)
            await generator.aclose()
            self.assertTrue(lease.closed)

        asyncio.run(run())

    def test_tokens_signed_by_java_are_accepted(self):
        java = shutil.which("java")
        if java is None:
            self.skipTest("Java runtime is not available")
        script = Path(__file__).resolve().parents[2] / "java" / "scripts" / "GenerateUserJwt.java"
        self.assertTrue(script.is_file(), script)

        def java_token(user_id: int, token_type: str = "user", iat_offset: int = 0, ttl: int = 3600) -> str:
            result = subprocess.run(
                [java, str(script), settings.jwt_secret, str(user_id), token_type, str(iat_offset), str(ttl)],
                capture_output=True, text=True, timeout=60,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            return result.stdout.strip()

        token = java_token(self.user_id)
        header = jwt.get_unverified_header(token)
        self.assertEqual(header["alg"], "HS256")
        self.assertEqual(header.get("typ"), "JWT")
        claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
        self.assertEqual(claims["sub"], str(self.user_id))
        self.assertEqual(claims["type"], "user")
        self.assertIn("jti", claims)
        self.assertIn("iat", claims)
        self.assertIn("exp", claims)

        accepted = self.ai_client.get("/ai/conversations", headers=self.headers(token))
        self.assertEqual(accepted.status_code, 200, accepted.text)
        self.assertEqual(self.ai_client.get(
            "/ai/conversations", headers=self.headers(java_token(self.user_id, "admin"))
        ).status_code, 401)
        self.assertEqual(self.ai_client.get(
            "/ai/conversations", headers=self.headers(java_token(self.user_id, ttl=-60))
        ).status_code, 401)

        revoked = java_token(self.user_id)
        with SessionLocal.begin() as db:
            db.add(RevokedUserToken(
                token_hash=hashlib.sha256(revoked.encode()).hexdigest(),
                expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
            ))
        self.assertEqual(self.ai_client.get(
            "/ai/conversations", headers=self.headers(revoked)
        ).status_code, 401)


    def test_retry_finds_request_older_than_the_context_window(self):
        from app.models import ChatMessage

        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        with SessionLocal.begin() as db:
            db.add(ChatMessage(
                conversation_id=conversation_id, role="user", content="old request",
                message_metadata={"request_id": "old-request"},
            ))
            db.flush()
            db.add(ChatMessage(conversation_id=conversation_id, role="assistant", content="old reply"))
            db.add_all([
                ChatMessage(conversation_id=conversation_id, role="user" if index % 2 == 0 else "assistant",
                            content=f"filler-{index}")
                for index in range(10)
            ])

        class Runner:
            async def invoke(self, request):
                raise AssertionError("a completed request must not call the model again")

        settings.dashscope_api_key = "test-only"
        try:
            with patch.object(settings, "chat_history_context_limit", 4), \
                 patch("app.routers.chat._agent_runner", return_value=Runner()):
                response = self.ai_client.post(
                    "/ai/chat", headers=headers,
                    json={"conversation_id": conversation_id, "message": "old request", "request_id": "old-request"},
                )
        finally:
            settings.dashscope_api_key = ""
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["reply"], "old reply")


    def test_java_token_version_claim_controls_account_wide_invalidation(self):
        prefix = f"uv:{self.user_id}:%"

        def clear_markers():
            with SessionLocal.begin() as db:
                db.execute(text("DELETE FROM revoked_user_tokens WHERE token_hash LIKE :prefix"), {"prefix": prefix})

        clear_markers()
        self.addCleanup(clear_markers)

        def call(**claims):
            return self.ai_client.get(
                "/ai/conversations", headers=self.headers(self.token(self.user_id, **claims))
            )

        # No version markers: legacy/missing and any non-negative version pass.
        self.assertEqual(call().status_code, 200)
        self.assertEqual(call(ver=0).status_code, 200)
        self.assertEqual(call(ver=7).status_code, 200)

        expires = datetime.now(timezone.utc) + timedelta(days=2)
        with SessionLocal.begin() as db:
            db.add_all([
                RevokedUserToken(token_hash=f"uv:{self.user_id}:1", expires_at=expires),
                RevokedUserToken(token_hash=f"uv:{self.user_id}:3", expires_at=expires),
            ])

        # The maximum marker is authoritative, and a missing ver means 0.
        self.assertEqual(call(ver=3).status_code, 200)
        self.assertEqual(call(ver=4).status_code, 200)
        self.assertEqual(call(ver=2).status_code, 401)
        self.assertEqual(call(ver=0).status_code, 401)
        self.assertEqual(call().status_code, 401)
        # Markers are scoped to the user id encoded in the token_hash prefix.
        self.assertEqual(self.ai_client.get(
            "/ai/conversations", headers=self.headers(self.token(self.other_user_id))
        ).status_code, 200)

    def test_invalid_token_version_claim_is_rejected(self):
        for version in ("1", True, -1, 1.5):
            with self.subTest(version=version):
                response = self.ai_client.get(
                    "/ai/conversations",
                    headers=self.headers(self.token(self.user_id, ver=version)),
                )
                self.assertEqual(response.status_code, 401, response.text)

    def test_token_version_read_failure_is_unavailable_without_details(self):
        from sqlalchemy.exc import OperationalError
        from sqlalchemy.orm import Session as OrmSession

        original = OrmSession.execute

        def failing_execute(self, statement, *args, **kwargs):
            sql = str(statement).upper()
            if "REVOKED_USER_TOKENS" in sql and "LIKE" in sql:
                raise OperationalError("sensitive uv query", {}, Exception("sensitive database error"))
            return original(self, statement, *args, **kwargs)

        with patch("sqlalchemy.orm.Session.execute", new=failing_execute):
            response = self.ai_client.get(
                "/ai/conversations", headers=self.headers(self.token(self.user_id))
            )
        self.assertEqual(response.status_code, 503, response.text)
        self.assertEqual(response.json(), {"detail": "Authentication temporarily unavailable"})
        self.assertNotIn("sensitive", response.text)


    def test_streaming_heartbeat_is_emitted_while_waiting_and_not_persisted(self):
        import asyncio
        from app.agent.contracts import ContentDelta
        from app.agent.streaming import ChatStreamingService

        class SlowRunner:
            async def stream(self, request):
                await asyncio.sleep(0.12)
                yield ContentDelta("first")
                await asyncio.sleep(0.12)
                yield ContentDelta("second")

        headers = self.headers(self.token(self.user_id))
        conversation_id = self.ai_client.post("/ai/conversations", headers=headers).json()["id"]
        settings.dashscope_api_key = "test-only"
        try:
            with patch.object(settings, "agent_stream_heartbeat_seconds", 0.05), \
                 patch("app.routers.chat._streaming_service", return_value=ChatStreamingService(SlowRunner())):
                response = self.ai_client.post(
                    "/ai/chat/stream", headers=headers,
                    json={"message": "hello", "conversation_id": conversation_id},
                )
        finally:
            settings.dashscope_api_key = ""
        self.assertEqual(response.status_code, 200, response.text)
        self.assertGreaterEqual(response.text.count(": heartbeat\n\n"), 2, response.text)
        for frame in (part for part in response.text.split("\n\n") if part):
            self.assertTrue(frame.startswith(": heartbeat") or frame.startswith("event: "), frame)
        self.assertLess(response.text.index(": heartbeat"), response.text.index("event: content.delta"))
        self.assertIn("event: complete", response.text)

        messages = self.ai_client.get(f"/ai/conversations/{conversation_id}/messages", headers=headers).json()
        assistant = [item for item in messages if item["role"] == "assistant"]
        self.assertEqual([item["content"] for item in assistant], ["firstsecond"])
        self.assertNotIn("heartbeat", "".join(item["content"] for item in messages))

    def test_streaming_disconnect_stops_heartbeat_cancels_upstream_and_releases_lease(self):
        import asyncio
        from app.agent.contracts import ContentDelta
        from app.agent.streaming import ChatStreamingService
        from app.routers.chat import _LeasedStreamingResponse

        class Lease:
            closed = False

            def close(self):
                self.closed = True

        class SlowRunner:
            cancelled = False

            async def stream(self, request):
                try:
                    await asyncio.sleep(10)
                    yield ContentDelta("never")
                finally:
                    self.cancelled = True

        async def run():
            lease = Lease()
            runner = SlowRunner()
            stream = ChatStreamingService(runner).stream_message(
                user_id=self.user_id,
                conversation_id=1,
                messages=[],
                system_prompt="system",
                memory_system_prompt="system",
                skills=(),
                lease=lease,
            )
            sent: list[bytes] = []

            async def receive():
                await asyncio.Future()

            async def send(message):
                if message["type"] == "http.response.body":
                    body = message.get("body", b"")
                    sent.append(body)
                    if b"heartbeat" in body:
                        raise RuntimeError("client disconnected")

            response = _LeasedStreamingResponse(stream, lease=lease)
            with patch.object(settings, "agent_stream_heartbeat_seconds", 0.02):
                try:
                    await response({"type": "http", "asgi": {"spec_version": "2.4"}}, receive, send)
                except BaseException:
                    pass
            for _ in range(50):
                if runner.cancelled and lease.closed:
                    break
                await asyncio.sleep(0.01)
            self.assertTrue(sent)
            self.assertTrue(runner.cancelled)
            self.assertTrue(lease.closed)

        asyncio.run(run())

    def test_production_enforces_streaming_timeout_budget(self):
        from pydantic import ValidationError

        base = {
            "app_env": "production",
            "jwt_secret": "test-production-key-with-32-characters",
            "cors_origins": "https://example.com",
            "_env_file": None,
        }
        config = Settings(
            **base, qwen_timeout_seconds=40, qwen_max_retries=1,
            agent_stream_heartbeat_seconds=20, ai_stream_timeout_budget_seconds=100,
        )
        self.assertEqual(config.ai_stream_timeout_budget_seconds, 100)
        with self.assertRaisesRegex(ValidationError, "AI_STREAM_TIMEOUT_BUDGET_SECONDS"):
            Settings(
                **base, qwen_timeout_seconds=40, qwen_max_retries=1,
                agent_stream_heartbeat_seconds=20.1, ai_stream_timeout_budget_seconds=100,
            )
        with self.assertRaisesRegex(ValidationError, "AI_STREAM_TIMEOUT_BUDGET_SECONDS"):
            Settings(
                **base, qwen_timeout_seconds=150, qwen_max_retries=2,
                agent_stream_heartbeat_seconds=15, ai_stream_timeout_budget_seconds=400,
            )
        # The documented default combination (120s x 3 + 15s) fits in 400s.
        Settings(**base, qwen_timeout_seconds=120, qwen_max_retries=2,
                 agent_stream_heartbeat_seconds=15, ai_stream_timeout_budget_seconds=400)
        # Development is not constrained by the production proxy budget.
        Settings(
            app_env="development", qwen_timeout_seconds=500, qwen_max_retries=10,
            agent_stream_heartbeat_seconds=15, ai_stream_timeout_budget_seconds=400, _env_file=None,
        )



if __name__ == "__main__":
    unittest.main()
