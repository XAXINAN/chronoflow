import asyncio
import base64
import json
import unittest
from unittest.mock import patch

from app.dependencies import ApiAuthError, AuthenticatedUser
from app.routers import voice_stream


class FakeClient:
    def __init__(self, messages):
        self.messages = list(messages)
        self.sent = []
        self.closed = None

    async def accept(self):
        return None

    async def receive_json(self):
        if not self.messages:
            await asyncio.sleep(3600)
        return self.messages.pop(0)

    async def send_json(self, data):
        self.sent.append(data)

    async def close(self, code=1000):
        if self.closed is None:
            self.closed = code


class FakeUpstream:
    def __init__(self, reply_after_finish=True):
        self.incoming = asyncio.Queue()
        self.sent = []
        self.closed = False
        self.reply_after_finish = reply_after_finish

    async def send(self, data):
        self.sent.append(data)
        if isinstance(data, str):
            message = json.loads(data)
            if message.get('header', {}).get('action') == 'finish-task' and self.reply_after_finish:
                await self.incoming.put(json.dumps({'header': {'event': 'result-generated'}, 'payload': {'output': {'sentence': {'sentence_id': 0, 'text': '明天下午开会'}}}}))
                await self.incoming.put(json.dumps({'header': {'event': 'task-finished'}}))

    async def recv(self):
        return await self.incoming.get()

    async def close(self):
        self.closed = True


class FakeConnect:
    def __init__(self, upstream):
        self.upstream = upstream

    async def _resolve(self):
        return self.upstream

    def __await__(self):
        return self._resolve().__await__()


class VoiceStreamTests(unittest.IsolatedAsyncioTestCase):
    async def test_authenticated_audio_streams_partial_and_final_results(self):
        client = FakeClient([
            {'type': 'auth', 'token': 'good-token'},
            {'type': 'audio', 'data': base64.b64encode(b'pcm').decode()},
            {'type': 'finish'},
        ])
        upstream = FakeUpstream()
        with patch.object(voice_stream, '_authenticate_stream', return_value=AuthenticatedUser(1)),              patch.object(voice_stream.settings, 'dashscope_api_key', 'test-key'),              patch.object(voice_stream.websockets, 'connect', side_effect=lambda *a, **k: FakeConnect(upstream)) as connect:
            await voice_stream.stream_voice(client)
        self.assertEqual([item['type'] for item in client.sent], ['ready', 'partial', 'final'])
        self.assertEqual(client.sent[1], {'type': 'partial', 'text': '明天下午开会'})
        self.assertEqual(client.sent[2], {'type': 'final', 'text': '明天下午开会'})
        self.assertIn(b'pcm', upstream.sent)
        parameters = json.loads(upstream.sent[0])['payload']['parameters']
        self.assertEqual(parameters['format'], 'pcm')
        self.assertEqual(parameters['sample_rate'], 16000)
        self.assertTrue(upstream.closed)
        self.assertIn('bearer test-key', connect.call_args.kwargs['additional_headers']['Authorization'])

    async def test_requires_authentication_before_connecting_upstream(self):
        client = FakeClient([{'type': 'auth', 'token': 'bad-token'}])
        with patch.object(voice_stream, '_authenticate_stream', side_effect=ApiAuthError(401, 'Invalid token', 'unauthenticated')),              patch.object(voice_stream.settings, 'dashscope_api_key', 'test-key'),              patch.object(voice_stream.websockets, 'connect') as connect:
            await voice_stream.stream_voice(client)
        self.assertEqual(client.sent[0], {'type': 'error', 'code': 'unauthenticated', 'message': '登录状态已失效，请重新登录'})
        self.assertEqual(client.closed, 4401)
        connect.assert_not_called()

    async def test_cancel_stops_without_final(self):
        client = FakeClient([
            {'type': 'auth', 'token': 'good-token'},
            {'type': 'audio', 'data': base64.b64encode(b'pcm').decode()},
            {'type': 'cancel'},
        ])
        upstream = FakeUpstream()
        with patch.object(voice_stream, '_authenticate_stream', return_value=AuthenticatedUser(1)),              patch.object(voice_stream.settings, 'dashscope_api_key', 'test-key'),              patch.object(voice_stream.websockets, 'connect', return_value=FakeConnect(upstream)):
            await voice_stream.stream_voice(client)
        self.assertEqual([item['type'] for item in client.sent], ['ready'])
        self.assertTrue(upstream.closed)

    async def test_invalid_base64_is_rejected(self):
        client = FakeClient([
            {'type': 'auth', 'token': 'good-token'},
            {'type': 'audio', 'data': '***'},
        ])
        upstream = FakeUpstream()
        with patch.object(voice_stream, '_authenticate_stream', return_value=AuthenticatedUser(1)),              patch.object(voice_stream.settings, 'dashscope_api_key', 'test-key'),              patch.object(voice_stream.websockets, 'connect', return_value=FakeConnect(upstream)):
            await voice_stream.stream_voice(client)
        self.assertEqual(client.sent[-1]['type'], 'error')
        self.assertEqual(client.sent[-1]['code'], 'invalid_audio')
        self.assertTrue(upstream.closed)
