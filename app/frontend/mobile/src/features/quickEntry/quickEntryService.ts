import { api } from '../../shared/services/api';
import type { EventItem } from '../../shared/models/api';
import type { RecognizedEntry } from '../../shared/domain/quickEntry';

export type QuickEntryResponse = RecognizedEntry & { items?: RecognizedEntry[]; has_more?: boolean };

export function requestQuickEntry(token: string, input: {
  kind: 'event' | 'todo';
  text: string;
  files: unknown[];
  local_now: string;
  signal: AbortSignal;
}): Promise<QuickEntryResponse> {
  const { signal, ...payload } = input;
  return api<QuickEntryResponse>('/ai/quick-entry', token, {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
    timeoutMs: 180_000,
  });
}

export function requestVoiceTranscription(token: string, audio: string, format: string, signal?: AbortSignal): Promise<{ text: string }> {
  return api<{ text: string }>('/ai/voice/transcribe', token, {
    method: 'POST',
    body: JSON.stringify({ audio, format }),
    signal,
    timeoutMs: 120_000,
  });
}

export function saveEventBatch(token: string, requestId: string, events: unknown[]): Promise<EventItem[]> {
  return api<EventItem[]>('/events/batch', token, {
    method: 'POST',
    body: JSON.stringify({ request_id: requestId, events }),
  });
}
