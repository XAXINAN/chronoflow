// SSE 心跳注释帧兼容（`: heartbeat`）+ 整体时限。
//
// 基础设施把 Nginx 读超时放宽到 400 秒，并要求 Python 等待模型时每 15 秒发送
// `: heartbeat`。客户端要求：
//  - 注释帧被忽略：不当事件、不报错、不结束；
//  - 心跳不写内容、不会触发 complete；
//  - 心跳不能把等待变成无限：仍保留整体硬上限。
import assert from 'node:assert/strict';
import {
  CHAT_STREAM_MAX_DURATION_MS,
  CHAT_STREAM_TOTAL_TIMEOUT_MESSAGE,
  consumeChatStream,
  handleChatFrame,
  isChatCommentFrame,
} from '../src/features/chat/chatStream.ts';

assert.equal(CHAT_STREAM_MAX_DURATION_MS, 10 * 60_000);
assert.equal(CHAT_STREAM_TOTAL_TIMEOUT_MESSAGE, '回复超时，已保留已收到的内容');

// --- 注释帧识别 ---
assert.equal(isChatCommentFrame(': heartbeat'), true);
assert.equal(isChatCommentFrame(':heartbeat'), true);
assert.equal(isChatCommentFrame(': heartbeat\n: another\n'), true);
assert.equal(isChatCommentFrame(''), true);
assert.equal(isChatCommentFrame(': heartbeat\nevent: content.delta'), false);
assert.equal(isChatCommentFrame('event: complete\ndata: {}'), false);

const content = [];
const tools = [];
const callbacks = { onContent: delta => content.push(delta), onToolCall: tool => tools.push(tool) };

// --- 单帧：注释被忽略 ---
assert.equal(handleChatFrame(': heartbeat', callbacks), false);
assert.deepEqual(content, []);
// 注释与事件同帧：注释行被忽略，事件照常处理。
assert.equal(handleChatFrame(': heartbeat\nevent: content.delta\ndata: {"delta":"甲"}', callbacks), false);
assert.deepEqual(content, ['甲']);
// 注释里的 "data:" 不是数据行，不能写入内容。
assert.equal(handleChatFrame(': data: {"delta":"假"}', callbacks), false);
assert.deepEqual(content, ['甲']);

// --- complete / error 语义不变（即使之前有心跳） ---
assert.equal(handleChatFrame(': heartbeat\nevent: complete\ndata: {}', callbacks), true);
assert.throws(() => handleChatFrame(': heartbeat\nevent: error\ndata: {"error":{"message":"boom"}}', callbacks), /boom/);

function readerFromChunks(chunks) {
  let index = 0;
  const state = { cancelled: false, released: false, reads: 0 };
  const reader = {
    async read() {
      state.reads += 1;
      if (index >= chunks.length) return { done: true };
      return { done: false, value: new TextEncoder().encode(chunks[index++]) };
    },
    async cancel() { state.cancelled = true; },
    releaseLock() { state.released = true; },
  };
  return { reader, state };
}

// --- 心跳夹在正常事件之间：内容正确拼接，不触发 complete ---
{
  const { reader, state } = readerFromChunks([
    ': heartbeat\n\n',
    'event: content.delta\ndata: {"delta":"你"}\n\n',
    // 连续多个心跳
    ': heartbeat\n\n: heartbeat\n\n: heartbeat\n\n',
    'event: content.delta\ndata: {"delta":"好"}\n\n',
    ': heartbeat\n',
    '\nevent: complete\ndata: {}\n\n',
  ]);
  const seen = [];
  await consumeChatStream(reader, { onContent: delta => seen.push(delta), onToolCall: () => {} });
  assert.deepEqual(seen, ['你', '好'], '心跳不得让内容被拼接或丢失');
  assert.equal(state.cancelled, true, '收到 complete 后取消底层流');
  assert.equal(state.released, true);
  assert.equal(state.reads, 6);
}

// --- 心跳被拆包在两次读取之间 ---
{
  const { reader } = readerFromChunks([
    'event: content.delta\ndata: {"delta":"A"}\n\n: hear',
    'tbeat\n\n: heartbeat\n\nevent: content.delta\ndata: {"delta":"B"}\n\nevent: complete\ndata: {}\n\n',
  ]);
  const seen = [];
  await consumeChatStream(reader, { onContent: delta => seen.push(delta), onToolCall: () => {} });
  assert.deepEqual(seen, ['A', 'B']);
}

// --- 心跳 + 工具调用仍然照常工作 ---
{
  const delivered = [];
  assert.equal(
    handleChatFrame(': heartbeat\nevent: tool.call\ndata: {"toolCall":{"id":"t1","name":"search","status":"started"}}', {
      onContent: () => {},
      onToolCall: tool => delivered.push(tool),
    }),
    false,
  );
  assert.equal(delivered[0].id, 't1');
}

// --- 连续心跳不会结束流（更不会 complete）：流在只有心跳时结束 = 连接中断 ---
{
  const { reader } = readerFromChunks([': heartbeat\n\n', ': heartbeat\n\n', ': heartbeat\n\n']);
  const seen = [];
  await assert.rejects(
    consumeChatStream(reader, { onContent: delta => seen.push(delta), onToolCall: () => {} }),
    /连接中断/,
  );
  assert.deepEqual(seen, [], '只有心跳时不能产生内容');
}

// --- 心跳不能把等待变成无限：整体上限仍然生效 ---
{
  let reads = 0;
  const reader = {
    read() {
      reads += 1;
      return new Promise(resolve => setTimeout(() => resolve({ done: false, value: new TextEncoder().encode(': heartbeat\n\n') }), 10));
    },
    async cancel() {},
    releaseLock() {},
  };
  await assert.rejects(
    consumeChatStream(reader, callbacks, 5_000, undefined, 60),
    error => error instanceof Error && error.message === CHAT_STREAM_TOTAL_TIMEOUT_MESSAGE,
  );
  assert.ok(reads > 1, '心跳会持续到达，但整体时限仍然结束等待');
}

// --- 完全没有数据（连心跳都没有）时仍走空闲超时 ---
{
  let cancelled = false;
  const reader = {
    read() { return new Promise(() => {}); },
    async cancel() { cancelled = true; },
    releaseLock() {},
  };
  await assert.rejects(consumeChatStream(reader, callbacks, 5, undefined, 60_000), /连接超时/);
  assert.equal(cancelled, true);
}

console.log('chat stream heartbeat tests passed');
