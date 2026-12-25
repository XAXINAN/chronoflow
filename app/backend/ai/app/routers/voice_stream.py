from __future__ import annotations

import asyncio
import base64
import binascii
import json
import logging
import uuid

import websockets
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from ..config import settings
from ..dependencies import ApiAuthError, authenticate_token
from ..database import SessionLocal
from ..services.voice_transcription import _DASHSCOPE_WS_URL, VoiceInputError, VoiceTranscriptionError

logger = logging.getLogger(__name__)
router = APIRouter()

MAX_STREAM_AUDIO_BYTES = 2_000_000
MAX_STREAM_CHUNK_BYTES = 64_000
SAMPLE_RATE = 16000


def _authenticate_stream(token: str):
    with SessionLocal() as db:
        return authenticate_token(token, db)


async def _error(websocket: WebSocket, code: str, message: str) -> None:
    try:
        await websocket.send_json({"type": "error", "code": code, "message": message})
    except Exception:
        pass


def _text(sentences: dict[int, str]) -> str:
    return "".join(sentences[key] for key in sorted(sentences)).strip()


@router.websocket('/ai/voice/stream')
async def stream_voice(websocket: WebSocket):
    await websocket.accept()
    upstream = None
    client_task = None
    upstream_task = None
    try:
        try:
            hello = await asyncio.wait_for(websocket.receive_json(), timeout=5)
        except Exception:
            await _error(websocket, 'unauthenticated', '语音识别需要登录后使用')
            await websocket.close(4401)
            return
        token = hello.get('token') if isinstance(hello, dict) and hello.get('type') == 'auth' else None
        if not isinstance(token, str) or not token:
            await _error(websocket, 'unauthenticated', '语音识别需要登录后使用')
            await websocket.close(4401)
            return
        try:
            await run_in_threadpool(_authenticate_stream, token)
        except ApiAuthError as error:
            if error.status_code == 403:
                await _error(websocket, 'account_disabled', '账号已停用')
                await websocket.close(4403)
            else:
                await _error(websocket, 'unauthenticated', '登录状态已失效，请重新登录')
                await websocket.close(4401)
            return
        except Exception:
            await _error(websocket, 'unavailable', '语音识别服务暂时不可用')
            await websocket.close(1011)
            return
        if not settings.dashscope_api_key:
            await _error(websocket, 'unavailable', '语音识别服务尚未配置')
            await websocket.close(1011)
            return

        await websocket.send_json({'type': 'ready', 'sample_rate': SAMPLE_RATE})
        upstream = await websockets.connect(
            _DASHSCOPE_WS_URL,
            additional_headers={'Authorization': f'bearer {settings.dashscope_api_key}'},
            open_timeout=15,
            close_timeout=5,
        )
        task_id = uuid.uuid4().hex
        await upstream.send(json.dumps({
            'header': {'action': 'run-task', 'task_id': task_id, 'streaming': 'duplex'},
            'payload': {
                'model': settings.asr_model,
                'task_group': 'audio',
                'task': 'asr',
                'function': 'recognition',
                'input': {},
                'parameters': {'format': 'pcm', 'sample_rate': SAMPLE_RATE, 'language_hints': ['zh']},
            },
        }))
        sentences: dict[int, str] = {}

        async def from_client() -> str:
            total = 0
            while True:
                try:
                    message = await websocket.receive_json()
                except (ValueError, TypeError, KeyError):
                    raise VoiceInputError('无法解析语音数据')
                kind = message.get('type') if isinstance(message, dict) else None
                if kind == 'audio':
                    raw = message.get('data')
                    if not isinstance(raw, str):
                        raise VoiceInputError('音频数据无效，请重新录音')
                    try:
                        chunk = base64.b64decode(raw, validate=True)
                    except (binascii.Error, ValueError):
                        raise VoiceInputError('音频数据无效，请重新录音')
                    if not chunk:
                        continue
                    if len(chunk) > MAX_STREAM_CHUNK_BYTES:
                        raise VoiceInputError('音频块过大')
                    total += len(chunk)
                    if total > MAX_STREAM_AUDIO_BYTES:
                        raise VoiceInputError('录音过长，请分次录制或缩短后重试')
                    await upstream.send(chunk)
                elif kind == 'finish':
                    await upstream.send(json.dumps({
                        'header': {'action': 'finish-task', 'task_id': task_id, 'streaming': 'duplex'},
                        'payload': {'input': {}},
                    }))
                    return 'finish'
                elif kind == 'cancel':
                    return 'cancel'
                else:
                    raise VoiceInputError('不支持的语音消息')

        async def from_upstream() -> str:
            while True:
                raw = await upstream.recv()
                if isinstance(raw, bytes):
                    continue
                try:
                    root = json.loads(raw)
                except (TypeError, ValueError):
                    continue
                header = root.get('header') or {}
                event = header.get('event')
                if event == 'result-generated':
                    sentence = ((root.get('payload') or {}).get('output') or {}).get('sentence') or {}
                    sentence_id = sentence.get('sentence_id', 0)
                    text = sentence.get('text', '')
                    if isinstance(sentence_id, int) and isinstance(text, str) and text:
                        sentences[sentence_id] = text
                        await websocket.send_json({'type': 'partial', 'text': _text(sentences)})
                elif event == 'task-finished':
                    await websocket.send_json({'type': 'final', 'text': _text(sentences)})
                    return 'final'
                elif event == 'task-failed':
                    raise VoiceTranscriptionError()

        client_task = asyncio.create_task(from_client())
        upstream_task = asyncio.create_task(from_upstream())
        while True:
            done, _ = await asyncio.wait({client_task, upstream_task}, return_when=asyncio.FIRST_COMPLETED)
            if upstream_task in done:
                await upstream_task.result()
                break
            action = client_task.result()
            if action == 'cancel':
                break
            try:
                await asyncio.wait_for(asyncio.shield(upstream_task), timeout=settings.asr_timeout_seconds)
            except asyncio.TimeoutError as exc:
                raise VoiceTranscriptionError() from exc
            await upstream_task.result()
            break
    except WebSocketDisconnect:
        pass
    except VoiceInputError as error:
        await _error(websocket, 'invalid_audio', str(error))
    except VoiceTranscriptionError:
        await _error(websocket, 'upstream_error', '语音识别失败，请稍后重试')
    except Exception as error:
        logger.warning('Voice stream failed: %s', type(error).__name__)
        await _error(websocket, 'upstream_error', '语音识别失败，请稍后重试')
    finally:
        for task in (client_task, upstream_task):
            if task is not None and not task.done():
                task.cancel()
        if upstream is not None:
            try:
                await upstream.close()
            except Exception:
                pass
        try:
            await websocket.close()
        except Exception:
            pass
