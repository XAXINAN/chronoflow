import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupNotificationTarget, groupNotificationTodoTarget } from '../src/features/groups/groupFormat.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => readFileSync(path.join(root, relative), 'utf8');

const dialog = read('src/shared/components/AppDialog.tsx');
assert.match(dialog, /secondary\?: boolean/);
assert.match(dialog, /!button\.secondary/);

const createGroup = read('src/features/groups/CreateGroupScreen.tsx');
const createOrder = [
  'accessibilityLabel="设置群头像"',
  '<Text style={gs.formLabel}>群名称',
  '<Text style={gs.formLabel}>群简介',
  '<Text style={gs.formLabel}>加入方式',
  '<Text style={gs.formLabel}>首条公告',
].map(token => createGroup.indexOf(token));
assert.ok(createOrder.every(index => index >= 0));
assert.deepEqual(createOrder, [...createOrder].sort((left, right) => left - right));
assert.match(createGroup, /style=\{\[gs\.formInput, gs\.inlineRow\]\}/);
assert.match(createGroup, /gs\.formSelectValue/);
assert.match(createGroup, /text: '直接加入', secondary: true/);
assert.match(createGroup, /text: '管理员审核', secondary: true/);

const manage = read('src/features/groups/GroupManageModal.tsx');
assert.match(manage, /section === 'root' \|\| section === initialSection/);
assert.match(manage, /onHardwareBack=\{goBack\}/);
assert.match(manage, /<GroupScreenModal/);
assert.match(manage, /<PageTransition routeKey=\{section\}/);
assert.match(manage, /style=\{\[gs\.formInput, gs\.inlineRow\]\}/);
assert.match(manage, /gs\.formSelectValue/);
assert.match(manage, /text: '直接加入', secondary: true/);
assert.match(manage, /text: '管理员审核', secondary: true/);
assert.doesNotMatch(manage, /inviteShareGlow|inviteValidBadge|inviteValidText|长期有效/);
assert.match(manage, /const canChangeRole = isOwner/);
assert.match(manage, /const canTransferOwner = isOwner/);
assert.match(manage, /const canRemove = !isTargetOwner && !isSelf/);
assert.doesNotMatch(manage, /inviter_nickname/);
assert.match(manage, /已向 \$\{value\} 发出邀请/);
assert.match(manage, /member\.role === 'admin' \? '管理员' : '普通成员'/);
assert.match(manage, /移交后你将变为\$\{nextRole\}/);
assert.match(manage, /管理员只能移出普通成员/);

const groupStyles = read('src/features/groups/groupStyles.ts');
assert.doesNotMatch(groupStyles, /inviteShareGlow|inviteValidBadge|inviteValidText/);

const detail = read('src/features/groups/GroupDetailScreen.tsx');
assert.match(detail, /text: '发布群日程', secondary: true/);
assert.match(detail, /text: '发布群待办', secondary: true/);
assert.match(detail, /<GroupScreenModal/);

const editor = read('src/features/groups/GroupContentEditor.tsx');
assert.match(editor, /styles\.formHeader/);
assert.match(editor, /styles\.formContent/);
assert.match(editor, /styles\.dateTimeRow/);
assert.match(editor, /styles\.recurBox/);
assert.match(editor, /styles\.unitChip/);
assert.match(editor, /<GroupScreenModal/);

const itemDetail = read('src/features/groups/GroupItemDetailModal.tsx');
assert.match(itemDetail, /<GroupScreenModal/);
assert.match(itemDetail, /markingRef/);
assert.doesNotMatch(itemDetail, /加入时间晚于截止时间/);
assert.match(itemDetail, /待办已截止，且你在发布后加入，仅可查看/);

const notifications = read('src/features/groups/GroupNotificationsScreen.tsx');
assert.match(notifications, /groupNotificationTarget\(item, groupEvents\)/);
assert.deepEqual(
  groupNotificationTodoTarget({ group_id: 7, reference_type: 'todo', reference_id: '42' }),
  { groupId: 7, kind: 'todo', todoId: 42 },
);
assert.equal(groupNotificationTodoTarget({ group_id: 7, reference_type: 'event', reference_id: '42' }), null);
assert.equal(groupNotificationTodoTarget({ group_id: null, reference_type: 'todo', reference_id: '42' }), null);
assert.equal(groupNotificationTodoTarget({ group_id: 7, reference_type: 'todo', reference_id: 'bad' }), null);
assert.deepEqual(
  groupNotificationTarget({ group_id: 7, reference_type: 'event', reference_id: '42:2026-01-02' }),
  { groupId: 7, kind: 'event', eventId: 42, occurrenceDate: '2026-01-02' },
);
assert.deepEqual(
  groupNotificationTarget(
    { group_id: 7, reference_type: 'event', reference_id: '42' },
    [{ id: 42, occurrence_date: '2026-01-02' }],
  ),
  { groupId: 7, kind: 'event', eventId: 42, occurrenceDate: '2026-01-02' },
);
assert.equal(groupNotificationTarget({ group_id: 7, reference_type: 'event', reference_id: '42' }), null);
assert.equal(groupNotificationTarget({ group_id: 7, reference_type: 'event', reference_id: '42:2026-02-30' }), null);

const join = read('src/features/groups/JoinGroupScreen.tsx');
assert.match(join, /<GroupScreenModal/);

const screenModal = read('src/features/groups/GroupScreenModal.tsx');
assert.match(screenModal, /animationType="none"/);
assert.match(screenModal, /outputRange: \[0, screenWidth\]/);
assert.match(screenModal, /translateX/);

for (const file of ['GroupDetailScreen.tsx', 'GroupContentEditor.tsx', 'GroupItemDetailModal.tsx', 'GroupManageModal.tsx', 'JoinGroupScreen.tsx']) {
  assert.doesNotMatch(read(`src/features/groups/${file}`), /animationType="slide"/, `${file} 不应再使用纵向 Modal 转场`);
}

console.log('group ui consistency tests passed');
