import assert from 'node:assert/strict';
import { selectAnnouncement } from '../src/features/announcements/announcementSelection.ts';

const notice = { id: 1, kind: 'notice', level: 'info', title: '普通公告', body: '正文', dismissible: true };
const update = { id: 2, kind: 'software_update', level: 'warning', title: '新版本', body: '请更新', dismissible: true };
const current = { versionCode: 10, updateChecked: true, updateInfo: { version_code: 10 } };

assert.deepEqual(selectAnnouncement([notice], { ...current, updateChecked: false }), { status: 'ready', announcement: notice });
assert.deepEqual(selectAnnouncement([update], { ...current, updateChecked: false }), { status: 'pending' });
assert.deepEqual(selectAnnouncement([update], { ...current, updateInfo: { version_code: 11 } }), { status: 'ready', announcement: update });
assert.deepEqual(selectAnnouncement([update, notice], current), { status: 'ready', announcement: notice });
assert.deepEqual(selectAnnouncement([update], { ...current, updateInfo: null }), { status: 'none' });
assert.deepEqual(selectAnnouncement([], current), { status: 'none' });

console.log('announcement selection tests passed');
