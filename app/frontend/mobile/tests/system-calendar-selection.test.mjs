import assert from 'node:assert/strict';
import { calendarSelectionFromMappingKeys, emptyCalendarSelection, normalizeCalendarSelection, mergeCalendarSelection, isCalendarItemSelected } from '../src/features/calendar/systemCalendarSelection.ts';
assert.deepEqual(normalizeCalendarSelection(null), emptyCalendarSelection());
assert.deepEqual(normalizeCalendarSelection({ events: [1, 1, -1, '2', 2.5], todos: [3, 3, 4] }), { events: [1], todos: [3, 4] });
const merged = mergeCalendarSelection({ events: [1], todos: [1] }, { events: [1, 2], todos: [3] });
assert.deepEqual(merged, { events: [1, 2], todos: [1, 3] });
assert.equal(isCalendarItemSelected(merged, 'event', 3), false);
assert.equal(isCalendarItemSelected(merged, 'todo', 1), true);

assert.deepEqual(calendarSelectionFromMappingKeys(['1@1700000000000', '1@1800000000000', '-2', '3', 'bad', '0']), { events: [1, 3], todos: [2] });
assert.throws(() => calendarSelectionFromMappingKeys({}), /映射无效/);
