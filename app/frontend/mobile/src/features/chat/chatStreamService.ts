import { fetch as expoFetch } from 'expo/fetch';
import { API_URL } from '../../shared/services/api';
import { handleChatFrame } from './chatStream';
import type { ChatStreamCallbacks } from './chatStream';

export async function streamChat(
  token: string,
  input: { message: string; conversation_id: number; request_id: string },
  callbacks: ChatStreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const response = await expoFetch(`${API_URL}/ai/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
    body: JSON.stringify(input),
    signal,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { detail?: unknown };
    throw new Error(typeof data.detail === 'string' ? data.detail : '纪灵暂时无法回复，请稍后再试');
  }
  if (!response.body) throw new Error('当前设备不支持流式接收');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let complete = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      buffer = buffer.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        complete = handleChatFrame(buffer.slice(0, boundary), callbacks) || complete;
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');
      }
      if (done) break;
    }
    if (buffer.trim()) complete = handleChatFrame(buffer, callbacks) || complete;
    if (!complete) throw new Error('连接中断，已保留已收到的内容');
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
