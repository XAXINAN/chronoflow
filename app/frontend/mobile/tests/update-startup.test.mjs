// 启动更新检查回归：未登录、加载中、加载失败时也必须能看到更新弹窗；
// 自动检查失败不能把“已检查”标志永久锁死，回到前台要能重试。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appContent = readFileSync(path.join(root, 'src/app/AppContent.tsx'), 'utf8');
const modalHost = readFileSync(path.join(root, 'src/app/AppModalHost.tsx'), 'utf8');
const controller = readFileSync(path.join(root, 'src/features/updates/useAppUpdateController.ts'), 'utf8');

assert.match(appContent, /import \{ AppAnnouncementHost \} from '\.\.\/features\/announcements\/AppAnnouncementHost';/);
assert.match(appContent, /const announcementOverlay = <AppAnnouncementHost update=\{updateController\} enabled=/);
assert.ok((appContent.match(/\{announcementOverlay\}/g) ?? []).length >= 4, '加载中、加载失败、未登录和主页面都必须挂载公告宿主');
assert.doesNotMatch(modalHost, /SoftwareUpdate|AppAnnouncementHost/, '公告宿主不能再只挂在登录后的 AppModalHost 里');

assert.match(controller, /startupUpdateChecked\.current = true;\s*void checkAppUpdate\(true\)\.then\(ok => \{ if \(!ok\) startupUpdateChecked\.current = false; \}\);/);
assert.match(controller, /if \(state === 'active'\) runStartupUpdateCheck\(true\);/);
assert.match(controller, /function runStartupUpdateCheck\(force = false\)/);
assert.match(controller, /async function checkAppUpdate\(automatic = false\): Promise<boolean>/);
assert.match(controller, /if \(checkingRef\.current\) return false;/);
assert.match(controller, /checkingRef\.current/, '版本检查必须有独立的在途锁');
assert.doesNotMatch(controller, /\[booting, policyAccepted, ageConfirmed, legalPageOpen, appUpdateBusy\]/, '检查失败不能再因 appUpdateBusy 变化触发自动重试循环');


console.log('startup update check tests passed');
