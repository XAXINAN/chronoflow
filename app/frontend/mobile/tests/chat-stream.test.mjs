import assert from 'node:assert/strict';
import { handleChatFrame } from '../src/features/chat/chatStream.ts';

const content = [];
const tools = [];
const callbacks = { onContent: delta => content.push(delta), onToolCall: tool => tools.push(tool) };
assert.equal(handleChatFrame('event: content.delta\ndata: {"delta":"你好"}', callbacks), false);
assert.deepEqual(content, ['你好']);
assert.equal(handleChatFrame('event: tool.call\ndata: {"toolCall":{"id":"1","name":"search","status":"started"}}', callbacks), false);
assert.equal(tools[0].id, '1');
assert.equal(handleChatFrame('event: complete\ndata: {}', callbacks), true);
assert.throws(() => handleChatFrame('event: error\ndata: {"error":{"message":"failed"}}', callbacks), /failed/);
console.log('chat stream event tests passed');
