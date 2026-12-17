import assert from 'node:assert/strict';
import { mergeIfUnchanged, pickRecognitionPrefill, validRecognitionTime } from '../src/shared/domain/recognitionDraft.ts';

assert.equal(validRecognitionTime('2026-12-15T09:30'), '2026-12-15T09:30');
assert.equal(validRecognitionTime(' 2026-12-15T09:30 '), '2026-12-15T09:30');
assert.equal(validRecognitionTime('2026-02-30T09:30'), null);
assert.equal(validRecognitionTime('2026-12-15 09:30'), null);
assert.equal(validRecognitionTime('tomorrow 9:30'), null);

assert.equal(pickRecognitionPrefill([]), null);
assert.equal(pickRecognitionPrefill([{ title: '  ', time: '', notes: '' }]), null);
assert.deepEqual(
  pickRecognitionPrefill([
    { title: ' ', time: 'not-a-date', notes: '' },
    { title: ' 产品评审 ', time: '2026-12-15T09:30', notes: ' 带上原型 ' },
  ]),
  { title: '产品评审', time: '2026-12-15T09:30', notes: '带上原型' },
);
assert.deepEqual(
  pickRecognitionPrefill([{ title: '只识别到标题', time: 'bad', notes: '   ' }]),
  { title: '只识别到标题' },
);

assert.equal(mergeIfUnchanged('', '', '识别标题'), '识别标题');
assert.equal(mergeIfUnchanged('手动标题', '', '识别标题'), '手动标题');
assert.equal(mergeIfUnchanged('2026-12-15T09:30', '2026-12-15T09:30', '2026-12-16T10:00'), '2026-12-16T10:00');
assert.equal(mergeIfUnchanged('2026-12-17T08:00', '2026-12-15T09:30', '2026-12-16T10:00'), '2026-12-17T08:00');
assert.equal(mergeIfUnchanged('', '', ''), '');

console.log('recognition draft tests passed');
