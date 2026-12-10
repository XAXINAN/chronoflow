import assert from 'node:assert/strict';
import { formatTodoDue, todoMetaLines } from '../src/features/todos/todo.ts';

const now = new Date(2026, 11, 31, 10);
assert.equal(formatTodoDue(new Date(2026, 11, 31, 9, 5), now), '今天 09:05');
assert.equal(formatTodoDue(new Date(2027, 0, 1, 9, 5), now), '明天 09:05');
assert.equal(formatTodoDue(new Date(2027, 0, 2, 9, 5), now), '2027年1月2日 09:05');
assert.deepEqual(todoMetaLines({ place_name: '办公室', due_at: 'not-a-date' }), ['办公室']);
console.log('todo formatting tests passed');
