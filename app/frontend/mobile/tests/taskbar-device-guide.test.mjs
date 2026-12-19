import assert from 'node:assert/strict';
import {
  OTHER_ANDROID_GUIDE,
  TASK_BAR_DEVICE_GUIDES,
  identifyTaskBarDevice,
  orderedTaskBarDeviceGuides,
  taskBarDeviceStepsText,
} from '../src/features/taskbar/deviceGuide.ts';

const cases = [
  [{ manufacturer: 'HUAWEI', model: 'ALN-AL00' }, 'huawei'],
  [{ manufacturer: 'HONOR', model: 'BVL-AN00' }, 'huawei'],
  [{ manufacturer: 'Xiaomi', brand: 'Redmi', model: '2312DRA50C' }, 'xiaomi'],
  [{ manufacturer: 'Xiaomi', brand: 'POCO', model: '23049PCD8G' }, 'xiaomi'],
  [{ manufacturer: 'OPPO', model: 'PHB110' }, 'oppo'],
  [{ manufacturer: 'OnePlus', model: 'PJD110' }, 'oppo'],
  [{ manufacturer: 'realme', model: 'RMX3888' }, 'oppo'],
  [{ manufacturer: 'vivo', model: 'V2254A' }, 'vivo'],
  [{ manufacturer: 'iQOO', model: 'V2309A' }, 'vivo'],
  [{ manufacturer: 'samsung', model: 'SM-S9180' }, 'samsung'],
  [{ manufacturer: 'Meizu', model: 'MEIZU 20' }, 'meizu'],
  [{ manufacturer: 'motorola', model: 'moto g54' }, 'lenovo-moto'],
  [{ manufacturer: 'asus', brand: 'ROG', model: 'AI2401' }, 'asus'],
  [{ manufacturer: 'nubia', brand: 'REDMAGIC', model: 'NX769J' }, 'zte-nubia'],
  [{ manufacturer: 'TECNO', model: 'PHANTOM V Fold' }, 'transsion'],
  [{ manufacturer: 'Google', model: 'Pixel 8' }, 'pixel-native'],
  [{ manufacturer: 'Sony', model: 'XQ-DQ72' }, 'sony-nokia'],
  [{ manufacturer: 'Acme', model: 'Phone X' }, OTHER_ANDROID_GUIDE.key],
];

for (const [device, expectedKey] of cases) {
  assert.equal(identifyTaskBarDevice(device).key, expectedKey, JSON.stringify(device));
}

assert.equal(identifyTaskBarDevice({}).key, OTHER_ANDROID_GUIDE.key);
assert.equal(new Set(TASK_BAR_DEVICE_GUIDES.map(guide => guide.key)).size, TASK_BAR_DEVICE_GUIDES.length);
for (const guide of TASK_BAR_DEVICE_GUIDES) {
  assert.ok(guide.steps.length >= 2, guide.key);
  assert.ok(guide.steps.every(step => step.length > 8), guide.key);
  assert.equal(taskBarDeviceStepsText(guide).includes('。；'), false, guide.key);
}

const current = identifyTaskBarDevice({ manufacturer: 'HUAWEI' });
const ordered = orderedTaskBarDeviceGuides(current);
assert.equal(ordered[0].key, 'huawei');
assert.equal(ordered.at(-1).key, OTHER_ANDROID_GUIDE.key);
assert.equal(ordered.length, TASK_BAR_DEVICE_GUIDES.length + 1);

const unknownOrdered = orderedTaskBarDeviceGuides(OTHER_ANDROID_GUIDE);
assert.equal(unknownOrdered.at(-1).key, OTHER_ANDROID_GUIDE.key);
assert.equal(unknownOrdered.length, TASK_BAR_DEVICE_GUIDES.length + 1);

console.log('taskbar device guide tests passed');
