import type { ChatToolCall } from '../../shared/models/api';

export type ChatStreamCallbacks = {
  onContent: (delta: string) => void;
  onToolCall: (toolCall: ChatToolCall) => void;
};

type StreamPayload = { delta?: string; error?: { message?: string }; toolCall?: ChatToolCall };

/** Read one complete server-sent event and notify the controller of domain events. */
export function handleChatFrame(frame: string, callbacks: ChatStreamCallbacks): boolean {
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

