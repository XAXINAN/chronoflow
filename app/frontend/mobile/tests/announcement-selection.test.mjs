import assert from 'node:assert/strict';
import { reopenAnnouncementsByKind, selectAnnouncement } from '../src/features/announcements/announcementSelection.ts';

const notice = { id: 1, kind: 'notice', level: 'info', title: '普通公告', body: '正文', dismissible: true };
const update = { id: 2, kind: 'software_update', level: 'warning', title: '新版本', body: '请更新', dismissible: true, update: { version_code: 11 } };
const staleUpdate = { ...update, id: 3, update: { version_code: 10 } };
const current = { versionCode: 10 };

assert.deepEqual(selectAnnouncement([notice], current), { status: 'ready', announcement: notice });
assert.deepEqual(selectAnnouncement([update], current), { status: 'ready', announcement: update });
assert.deepEqual(selectAnnouncement([staleUpdate, notice], current), { status: 'ready', announcement: notice });
assert.deepEqual(selectAnnouncement([update], { versionCode: 11 }), { status: 'none' });
assert.deepEqual(selectAnnouncement([{ ...update, update: undefined }], current), { status: 'none' });
assert.deepEqual(selectAnnouncement([], current), { status: 'none' });

const dismissed = new Set([notice.id, update.id, 99]);
const reopened = reopenAnnouncementsByKind(dismissed, [notice, update], 'software_update');
assert.deepEqual([...reopened].sort((a, b) => a - b), [notice.id, 99], '只重新打开指定类型的公告');
assert.deepEqual([...dismissed].sort((a, b) => a - b), [1, 2, 99], '不得修改原 dismissed 集合');
const visible = [update, notice].filter(item => !reopened.has(item.id));
assert.deepEqual(selectAnnouncement(visible, current), { status: 'ready', announcement: update });

console.log('announcement selection tests passed');
