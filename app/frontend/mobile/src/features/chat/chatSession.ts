import type { ChatToolCall } from '../../shared/models/api';

export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; streaming?: boolean; toolCalls?: ChatToolCall[] };

/** Guards asynchronous chat work against account changes and stale selections. */
export class ChatSession {
  generation = 0;
  selection = 0;
  list = 0;
  controller: AbortController | null = null;

  isCurrent(generation: number, selection?: number): boolean {
    return this.generation === generation && (selection === undefined || this.selection === selection);
  }

  reset(): void {
    this.generation++;
    this.selection++;
    this.list++;
    this.controller?.abort();
    this.controller = null;
  }

  finish(controller: AbortController): void {
    if (this.controller === controller) this.controller = null;
  }
}
