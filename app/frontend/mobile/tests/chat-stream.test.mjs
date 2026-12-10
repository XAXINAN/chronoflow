import assert from 'node:assert/strict';
import { consumeChatStream, handleChatFrame, MAX_CHAT_FRAME_LENGTH, withChatTimeout } from '../src/features/chat/chatStream.ts';

const content = [];
const tools = [];
const callbacks = { onContent: delta => content.push(delta), onToolCall: tool => tools.push(tool) };
assert.equal(handleChatFrame('event: content.delta\ndata: {"delta":"你好"}', callbacks), false);
assert.deepEqual(content, ['你好']);
assert.equal(handleChatFrame('event: tool.call\ndata: {"toolCall":{"id":"1","name":"search","status":"started"}}', callbacks), false);
assert.equal(tools[0].id, '1');
assert.equal(handleChatFrame('event: complete\ndata: {}', callbacks), true);
assert.throws(() => handleChatFrame('event: error\ndata: {"error":{"message":"failed"}}', callbacks), /failed/);
assert.throws(() => handleChatFrame('x'.repeat(MAX_CHAT_FRAME_LENGTH + 1), callbacks), /过大/);
let reads = 0, cancelled = false, released = false;
const reader = {
  async read() { reads++; if (reads > 1) throw new Error('read after complete'); return { done: false, value: new TextEncoder().encode('event: complete\ndata: {}\n\n') }; },
  async cancel() { cancelled = true; },
  releaseLock() { released = true; },
};
await consumeChatStream(reader, callbacks);
assert.equal(reads, 1);
assert.equal(cancelled, true);
assert.equal(released, true);
const interrupted = {
  async read() { return { done: true }; },
  async cancel() {},
  releaseLock() {},
};
await assert.rejects(consumeChatStream(interrupted, callbacks), /连接中断/);
const oversized = {
  async read() { return { done: false, value: new TextEncoder().encode('x'.repeat(MAX_CHAT_FRAME_LENGTH + 1)) }; },
  async cancel() {},
  releaseLock() {},
};
await assert.rejects(consumeChatStream(oversized, callbacks), /过大/);
let timeoutCancelled = false;
const stalled = {
  read() { return new Promise(() => {}); },
  async cancel() { timeoutCancelled = true; },
  releaseLock() {},
};
await assert.rejects(consumeChatStream(stalled, callbacks, 5), /连接超时/);
assert.equal(timeoutCancelled, true);
let connectionAborted = false;
await assert.rejects(withChatTimeout(new Promise(() => {}), 5, () => { connectionAborted = true; }), /连接超时/);
assert.equal(connectionAborted, true);
assert.equal(await withChatTimeout(Promise.resolve('ok'), 100), 'ok');
const cancelledSignal = new AbortController();
const waiting = withChatTimeout(new Promise(() => {}), 1000, undefined, cancelledSignal.signal);
cancelledSignal.abort();
await assert.rejects(waiting, { name: 'AbortError' });
console.log('chat stream event tests passed');
