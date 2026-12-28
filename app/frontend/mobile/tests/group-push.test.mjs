import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GROUP_PUSH_CHANNEL_ID,
  GROUP_PUSH_PROJECT_ID,
  groupPushDestination,
  groupPushNotificationData,
  groupPushPlatform,
  parseGroupPushData,
} from '../src/features/groups/groupPush.ts';

assert.equal(GROUP_PUSH_CHANNEL_ID, 'chronoflow-groups-private');
assert.equal(GROUP_PUSH_PROJECT_ID, 'f72c5b79-c73a-428f-9580-8b83683a7993');
assert.equal(groupPushPlatform('Android'), 'android');
assert.equal(groupPushPlatform(' iOS '), 'ios');
assert.equal(groupPushPlatform('web'), null);

assert.deepEqual(parseGroupPushData({
  source: 'group',
  groupId: 12,
  notificationId: '44',
  kind: ' group_todo_created ',
  referenceType: 'TODO',
  referenceId: '99',
}), {
  groupId: 12,
  notificationId: 44,
  kind: 'group_todo_created',
  referenceType: 'todo',
  referenceId: '99',
});
assert.equal(parseGroupPushData({ source: 'personal', groupId: 12 }), null);
assert.equal(parseGroupPushData(null), null);
assert.deepEqual(parseGroupPushData({
  source: 'group',
  groupId: '0',
  notificationId: -1,
  referenceType: 123,
  referenceId: null,
}), {
  groupId: null,
  notificationId: null,
  kind: null,
  referenceType: null,
  referenceId: null,
});

const target = parseGroupPushData({
  source: 'group',
  groupId: '12',
  notificationId: 44,
  referenceType: 'todo',
  referenceId: '99',
});
assert.ok(target);
assert.deepEqual(groupPushDestination(target), { screen: 'group', groupId: 12, todoId: 99 });
assert.deepEqual(groupPushDestination(parseGroupPushData({
  source: 'group', groupId: 12, referenceType: 'event', referenceId: '8',
})), { screen: 'group', groupId: 12, todoId: null, eventId: 8, occurrenceDate: null });
assert.deepEqual(groupPushDestination(parseGroupPushData({
  source: 'group', groupId: 12, referenceType: 'event', referenceId: '8:2026-01-02',
})), { screen: 'group', groupId: 12, todoId: null, eventId: 8, occurrenceDate: '2026-01-02' });
assert.deepEqual(groupPushDestination(parseGroupPushData({
  source: 'group', groupId: 12, referenceType: 'event', referenceId: '8:2026-02-30',
})), { screen: 'group', groupId: 12, todoId: null });
assert.deepEqual(groupPushDestination(parseGroupPushData({
  source: 'group', groupId: 12, kind: 'group_dissolved', referenceType: 'group', referenceId: '12',
})), { screen: 'notifications' });
assert.deepEqual(groupPushDestination(parseGroupPushData({
  source: 'group', notificationId: 44,
})), { screen: 'notifications' });
assert.deepEqual(groupPushDestination(parseGroupPushData({
  source: 'group', groupId: 12, referenceType: 'todo', referenceId: 'bad',
})), { screen: 'group', groupId: 12, todoId: null });

assert.deepEqual(groupPushNotificationData({
  notification: {
    request: {
      content: {
        data: { source: 'group', groupId: 12, referenceType: 'todo', referenceId: '99' },
      },
    },
  },
}), {
  groupId: 12,
  notificationId: null,
  kind: null,
  referenceType: 'todo',
  referenceId: '99',
});
assert.equal(groupPushNotificationData({ notification: { request: { content: { data: { source: 'personal' } } } } }), null);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => readFileSync(path.join(root, relative), 'utf8');
const groupService = read('src/features/groups/groupService.ts');
assert.match(groupService, /\/groups\/push-devices\/register/);
assert.match(groupService, /\/groups\/push-devices\/unregister/);

const manageModal = read('src/features/groups/GroupManageModal.tsx');
assert.equal(manageModal.includes('暂未接入'), false);
assert.match(manageModal, /ensureGroupPushRegistered\(token, \{ requestPermission: true/);

const pushService = read('src/features/groups/groupPushService.ts');
assert.match(pushService, /getExpoPushTokenAsync/);
assert.match(pushService, /setNotificationChannelAsync\(GROUP_PUSH_CHANNEL_ID/);
assert.match(pushService, /requestPermissionsAsync/);
assert.match(pushService, /AndroidNotificationVisibility\.PRIVATE/);

const appConfig = read('app.config.js');
assert.match(appConfig, /GOOGLE_SERVICES_JSON/);
assert.match(appConfig, /google-services\.json/);
assert.match(appConfig, /GOOGLE_IOS_SERVICES_FILE/);
assert.match(appConfig, /GoogleService-Info\.plist/);
assert.match(appConfig, /defaultChannel: 'chronoflow-groups-private'/);
assert.match(appConfig, /mode: notificationMode/);

const usePush = read('src/features/groups/useGroupPush.ts');
assert.match(usePush, /addPushTokenListener/);
assert.match(usePush, /ensureGroupPushRegistered\(currentToken\)/);
assert.match(usePush, /unregisterGroupPushDevice\(currentToken\)/);

const pushNavigation = read('src/features/groups/useGroupPushNavigation.ts');
assert.match(pushNavigation, /getLastNotificationResponse/);
assert.match(pushNavigation, /addNotificationResponseReceivedListener/);
assert.match(pushNavigation, /groupPushDestination/);
assert.match(pushNavigation, /destination\.eventId/);
assert.match(pushNavigation, /destination\.todoId/);
assert.match(pushNavigation, /userDataFetching/);

const appContent = read('src/app/AppContent.tsx');
assert.match(appContent, /useGroupPush\(\{ token, accountId: account\?\.id \}\)/);
assert.match(appContent, /useGroupPushNavigation\(/);
assert.match(appContent, /groupPushUnregisterRef/);
assert.match(appContent, /groupsController\.focusRequestId/);
const session = read('src/app/useAppSession.ts');
assert.match(session, /groupPushUnregisterRef/);
assert.match(session, /Promise\.allSettled\(\[taskBarShutdown, groupPushUnregister\]\)/);
assert.match(session, /preservePreferences: !clearConsent/);

const groupsController = read('src/features/groups/useGroupsController.ts');
assert.match(groupsController, /focusRequestId/);
assert.match(groupsController, /setFocusRequestId\(current => current \+ 1\)/);
const groupDetail = read('src/features/groups/GroupDetailScreen.tsx');
assert.match(groupDetail, /setTab\('日程'\)/);
assert.match(groupDetail, /setTab\('待办'\)/);
assert.match(groupDetail, /detailLoading \|\| userDataFetching/);

for (const file of [
  'src/features/groups/GroupContentEditor.tsx',
  'src/features/groups/GroupManageModal.tsx',
  'src/features/groups/GroupItemDetailModal.tsx',
  'src/features/groups/GroupDetailScreen.tsx',
  'src/features/groups/JoinGroupScreen.tsx',
]) {
  assert.match(read(file), /GroupModalSafeArea/, `${file} 必须补齐模态页状态栏安全区`);
}

console.log('group push tests passed');
