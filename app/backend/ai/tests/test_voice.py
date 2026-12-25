import base64
import json
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.routers import voice as voice_router
from app.schemas.voice import VoiceTranscriptionInput
from app.services import voice_transcription as voice_service


def encoded(data: bytes) -> str:
    return base64.b64encode(data).decode()


class FakeWebSocket:
    def __init__(self, messages):
        self.messages = iter(messages)
        self.sent = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    async def send(self, data):
        self.sent.append(data)

    async def recv(self):
        return next(self.messages)


class VoiceTranscriptionRouterTests(unittest.IsolatedAsyncioTestCase):
    async def test_returns_transcribed_text(self):
        body = VoiceTranscriptionInput(audio=encoded(b"audio"), format="m4a")
        transcribe = AsyncMock(return_value="明天下午开会")
        with patch.object(voice_router, "transcribe_audio", transcribe):
            result = await voice_router.transcribe_voice(body, user=None)
        self.assertEqual(result.text, "明天下午开会")
        transcribe.assert_awaited_once_with(body.audio, "m4a")

    async def test_missing_provider_configuration_is_reported(self):
        body = VoiceTranscriptionInput(audio=encoded(b"audio"), format="m4a")
        with patch.object(
            voice_router,
            "transcribe_audio",
            AsyncMock(side_effect=voice_service.VoiceConfigurationError()),
        ):
            with self.assertRaises(HTTPException) as error:
                await voice_router.transcribe_voice(body, user=None)
        self.assertEqual(error.exception.status_code, 503)
        self.assertEqual(error.exception.detail, "语音识别服务尚未配置")

    async def test_upstream_failure_is_reported(self):
        body = VoiceTranscriptionInput(audio=encoded(b"audio"), format="m4a")
        with patch.object(
            voice_router,
            "transcribe_audio",
            AsyncMock(side_effect=voice_service.VoiceTranscriptionError()),
        ):
            with self.assertRaises(HTTPException) as error:
                await voice_router.transcribe_voice(body, user=None)
        self.assertEqual(error.exception.status_code, 502)
        self.assertEqual(error.exception.detail, "语音识别失败，请稍后重试")

    async def test_invalid_audio_is_reported_as_input_error(self):
        body = VoiceTranscriptionInput(audio=encoded(b"audio"), format="m4a")
        with patch.object(
            voice_router,
            "transcribe_audio",
            AsyncMock(side_effect=voice_service.VoiceInputError("音频内容为空")),
        ):
            with self.assertRaises(HTTPException) as error:
                await voice_router.transcribe_voice(body, user=None)
        self.assertEqual(error.exception.status_code, 422)
        self.assertEqual(error.exception.detail, "音频内容为空")

    def test_endpoint_requires_authentication_and_disables_caching(self):
        with TestClient(app) as client:
            response = client.post("/ai/voice/transcribe", json={})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.headers["cache-control"], "no-store")


class VoiceTranscriptionServiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_rejects_audio_when_provider_is_not_configured(self):
        settings = voice_service.settings
        with patch.object(settings, "dashscope_api_key", ""):
            with self.assertRaises(voice_service.VoiceConfigurationError):
                await voice_service.transcribe_audio(encoded(b"audio"), "m4a")

    async def test_rejects_malformed_empty_and_oversized_audio(self):
        settings = voice_service.settings
        with patch.object(settings, "dashscope_api_key", "test-key"):
            with self.assertRaises(voice_service.VoiceInputError):
                await voice_service.transcribe_audio("***not-base64***", "m4a")
            with self.assertRaises(voice_service.VoiceInputError):
                await voice_service.transcribe_audio("", "m4a")
            oversized = base64.b64encode(b"a" * (voice_service.MAX_AUDIO_BYTES + 1)).decode()
            with self.assertRaises(voice_service.VoiceInputError):
                await voice_service.transcribe_audio(oversized, "m4a")

    async def test_transcribes_wav_through_dashscope_and_sorts_sentences(self):
        settings = voice_service.settings
        ws = FakeWebSocket(
            [
                json.dumps(
                    {
                        "header": {"event": "result-generated"},
                        "payload": {"output": {"sentence": {"sentence_id": 1, "text": "开会"}}},
                    }
                ),
                json.dumps(
                    {
                        "header": {"event": "result-generated"},
                        "payload": {"output": {"sentence": {"sentence_id": 0, "text": "明天"}}},
                    }
                ),
                json.dumps({"header": {"event": "task-finished"}}),
            ]
        )
        connect_args = {}

        def fake_connect(url, **kwargs):
            connect_args["url"] = url
            connect_args.update(kwargs)
            return ws

        with patch.object(settings, "dashscope_api_key", "test-key"), patch.object(
            voice_service.websockets, "connect", fake_connect
        ):
            text = await voice_service.transcribe_audio(encoded(b"RIFF-wav"), "wav")

        self.assertEqual(text, "明天开会")
        self.assertTrue(connect_args["url"].startswith("wss://dashscope.aliyuncs.com/"))
        self.assertEqual(connect_args["additional_headers"]["Authorization"], "bearer test-key")
        run_task = json.loads(ws.sent[0])
        self.assertEqual(run_task["header"]["action"], "run-task")
        self.assertEqual(run_task["payload"]["model"], settings.asr_model)
        self.assertEqual(ws.sent[1], b"RIFF-wav")
        self.assertEqual(json.loads(ws.sent[2])["header"]["action"], "finish-task")

    async def test_provider_task_failure_becomes_recognition_error(self):
        settings = voice_service.settings
        ws = FakeWebSocket(
            [json.dumps({"header": {"event": "task-failed", "error_message": "provider detail"}})]
        )
        with patch.object(settings, "dashscope_api_key", "test-key"), patch.object(
            voice_service.websockets, "connect", lambda *_args, **_kwargs: ws
        ):
            with self.assertRaises(voice_service.VoiceTranscriptionError):
                await voice_service.transcribe_audio(encoded(b"RIFF-wav"), "wav")

    async def test_compressed_audio_requires_ffmpeg_conversion(self):
        settings = voice_service.settings
        with patch.object(settings, "dashscope_api_key", "test-key"), patch.object(
            voice_service.subprocess, "run", side_effect=FileNotFoundError("ffmpeg")
        ):
            with self.assertRaises(voice_service.VoiceInputError):
                await voice_service.transcribe_audio(encoded(b"m4a-bytes"), "m4a")
