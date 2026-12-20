import assert from 'node:assert/strict';
import { notificationPermissionGranted } from '../src/features/taskbar/permissionStatus.ts';
assert.equal(notificationPermissionGranted({ granted: true, status: 'granted' }), true);
assert.equal(notificationPermissionGranted({ granted: true, status: 'denied' }), false);
assert.equal(notificationPermissionGranted({ granted: false, status: 'granted' }), false);
assert.equal(notificationPermissionGranted({ granted: false, status: 'undetermined' }), false);
