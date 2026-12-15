import { fetch as expoFetch } from 'expo/fetch';
import { API_URL, handleAuthenticationFailure } from '../../shared/services/api';
import { CHAT_STREAM_IDLE_TIMEOUT_MS, CHAT_STREAM_MAX_DURATION_MS, consumeChatStream, withChatTimeout } from './chatStream';
import type { ChatStreamCallbacks } from './chatStream';

export async function streamChat(
  token: string,
  input: { message: string; conversation_id: number; request_id: string },
  callbacks: ChatStreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort);
  try {
    const response = await withChatTimeout(expoFetch(`${API_URL}/ai/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      body: JSON.stringify(input),
      signal: controller.signal,
    }), CHAT_STREAM_IDLE_TIMEOUT_MS, abort, controller.signal);
    if (!response.ok) {
      const data = await withChatTimeout(response.json().catch(() => ({})), CHAT_STREAM_IDLE_TIMEOUT_MS, abort, controller.signal) as { detail?: unknown };
      handleAuthenticationFailure(response.status, data?.detail, token);
      throw new Error(typeof data?.detail === 'string' ? data.detail : '纪灵暂时无法回复，请稍后再试');
    }
    if (!response.body) throw new Error('当前设备不支持流式接收');
    // 心跳注释帧由 consumeChatStream 忽略；整体时长上限独立于心跳，避免模型卡死时无限等待。
    await consumeChatStream(response.body.getReader(), callbacks, CHAT_STREAM_IDLE_TIMEOUT_MS, controller.signal, CHAT_STREAM_MAX_DURATION_MS);
  } finally { signal?.removeEventListener('abort', abort); }
}
