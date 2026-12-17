import assert from 'node:assert/strict';
import { quickEntryDate } from '../src/shared/domain/quickEntry.ts';
assert.equal(quickEntryDate('2026-12-17T15:30')?.getMinutes(), 30);
assert.equal(quickEntryDate('2026-02-30T15:30'), null);
assert.equal(quickEntryDate('2026-12-17'), null);
assert.equal(quickEntryDate('2026-12-17T25:00'), null);
