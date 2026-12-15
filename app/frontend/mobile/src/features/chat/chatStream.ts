import type { ChatToolCall } from '../../shared/models/api';

export type ChatStreamCallbacks = {
  onContent: (delta: string) => void;
  onToolCall: (toolCall: ChatToolCall) => void;
};

type StreamPayload = { delta?: string; error?: { message?: string }; toolCall?: ChatToolCall };
export const MAX_CHAT_FRAME_LENGTH = 1024 * 1024;
/** 单次读取（socket 空闲）超时。心跳帧只证明连接存活。 */
export const CHAT_STREAM_IDLE_TIMEOUT_MS = 150_000;
/**
 * 整个流的硬上限（10 分钟）。
 *
 * 服务端在等待模型时每 15 秒发送 `: heartbeat` 注释帧；如果只按"每次读取"计时，
 * 心跳会不断重置空闲超时，模型真的卡死时客户端会无限等待。因此除了空闲超时，
 * 还必须有整体上限：无论收到多少心跳，超过该时长即结束并保留已收到的内容。
 */
export const CHAT_STREAM_MAX_DURATION_MS = 10 * 60_000;
export const CHAT_STREAM_TOTAL_TIMEOUT_MESSAGE = '回复超时，已保留已收到的内容';

export async function withChatTimeout<T>(operation: Promise<T>, timeoutMs: number, onTimeout?: () => void, signal?: AbortSignal): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('回复连接超时，已保留已收到的内容'));
      onTimeout?.();
    }, timeoutMs);
  });
  const cancelled = new Promise<never>((_, reject) => {
    onAbort = () => reject(Object.assign(new Error('请求已取消'), { name: 'AbortError' }));
    if (signal?.aborted) onAbort();
    else signal?.addEventListener('abort', onAbort);
  });
  try { return await Promise.race([cancelled, operation, timeout]); }
  finally {
    if (timer !== undefined) clearTimeout(timer);
    if (onAbort) signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * SSE 注释帧（以 `:` 开头的行，例如 `: heartbeat`）不承载事件数据。
 * 它既不是事件，也不能被当作错误或结束；混合帧里的注释行同样会被忽略。
 */
export function isChatCommentFrame(frame: string): boolean {
  return frame.split('\n').every(line => line.trim() === '' || line.startsWith(':'));
}

/** Read one complete server-sent event and notify the controller of domain events. */
export function handleChatFrame(frame: string, callbacks: ChatStreamCallbacks): boolean {
  if (frame.length > MAX_CHAT_FRAME_LENGTH) throw new Error('回复事件过大，请稍后重试');
  // 心跳 / 注释帧直接忽略：不写内容、不抛错、不触发 complete。
  if (isChatCommentFrame(frame)) return false;
  const lines = frame.split('\n');
  const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim() || 'message';
  const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
  if (!data) return false;
  const payload = JSON.parse(data) as StreamPayload;
  if (event === 'content.delta' && payload.delta) callbacks.onContent(payload.delta);
  else if (event === 'tool.call' && payload.toolCall) callbacks.onToolCall(payload.toolCall);
  else if (event === 'error') throw new Error(payload.error?.message || '纪灵暂时无法回复，请稍后再试');
  return event === 'complete';
}

export async function consumeChatStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  callbacks: ChatStreamCallbacks,
  idleTimeoutMs = CHAT_STREAM_IDLE_TIMEOUT_MS,
  signal?: AbortSignal,
  maxDurationMs = CHAT_STREAM_MAX_DURATION_MS,
): Promise<void> {
  const decoder = new TextDecoder();
  const deadline = Date.now() + maxDurationMs;
  let buffer = '';
  try {
    while (true) {
      // 心跳只维持连接，不延长整体时限：每次读取的预算同时受剩余总时长约束。
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(CHAT_STREAM_TOTAL_TIMEOUT_MESSAGE);
      const budget = Math.min(idleTimeoutMs, remaining);
      let budgetExceeded = false;
      let done = false;
      let value: Uint8Array | undefined;
      try {
        const chunk = await withChatTimeout(reader.read(), budget, () => { budgetExceeded = true; }, signal);
        done = chunk.done;
        value = chunk.value;
      } catch (error) {
        // 剩余总时长先于空闲超时耗尽：按整体超时报告（心跳不能把等待变成无限）。
        if (budgetExceeded && remaining <= idleTimeoutMs) throw new Error(CHAT_STREAM_TOTAL_TIMEOUT_MESSAGE);
        throw error;
      }
      buffer += decoder.decode(value, { stream: !done });
      buffer = buffer.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const complete = handleChatFrame(buffer.slice(0, boundary), callbacks);
        buffer = buffer.slice(boundary + 2);
        if (complete) {
          void reader.cancel().catch(() => {});
          return;
        }
        boundary = buffer.indexOf('\n\n');
      }
      if (buffer.length > MAX_CHAT_FRAME_LENGTH) throw new Error('回复事件过大，请稍后重试');
      if (done) {
        if (buffer.trim() && handleChatFrame(buffer, callbacks)) return;
        throw new Error('连接中断，已保留已收到的内容');
      }
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

