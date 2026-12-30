import assert from 'node:assert/strict';
import { formatTodoDue, sortTodosForList, todoDueLabel, todoMetaLines } from '../src/features/todos/todo.ts';

const now = new Date(2026, 11, 31, 10);
assert.equal(formatTodoDue(new Date(2026, 11, 31, 9, 5), now), '今天 09:05');
assert.equal(formatTodoDue(new Date(2027, 0, 1, 9, 5), now), '明天 09:05');
assert.equal(formatTodoDue(new Date(2027, 0, 2, 9, 5), now), '2027年1月2日 09:05');
assert.equal(formatTodoDue(new Date(2027, 0, 7, 12, 0), now), '2027年1月7日 12:00');
assert.equal(formatTodoDue(new Date(2027, 0, 7, 0, 0), now), '2027年1月7日 00:00');
assert.equal(todoDueLabel({ due_at: new Date(2026, 11, 31, 9, 5).toISOString() }, now), '今天 09:05');
assert.equal(todoDueLabel({ due_at: new Date(2027, 0, 7, 12, 0).toISOString() }, now), '2027年1月7日 12:00');
assert.equal(todoDueLabel({ due_at: null }, now), null);
assert.equal(todoDueLabel({ due_at: 'not-a-date' }, now), null);
assert.deepEqual(todoMetaLines({ place_name: '办公室', due_at: 'not-a-date' }), ['办公室']);
assert.deepEqual(sortTodosForList([
  { id: 1, source: 'personal', due_at: null },
  { id: 2, source: 'group', due_at: '2026-12-31T12:00:00+08:00' },
  { id: 3, source: 'personal', due_at: '2026-12-31T09:00:00+08:00' },
  { id: 4, source: 'group', due_at: '2026-12-31T09:00:00+08:00' },
  { id: 5, source: 'personal', due_at: null },
  { id: 6, source: 'group', due_at: null },
]).map(todo => todo.id), [4, 3, 2, 6, 1, 5]);
console.log('todo formatting tests passed');
