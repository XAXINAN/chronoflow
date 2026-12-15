import { NativeModules, Platform } from 'react-native';
import { API_URL } from '../../shared/services/api';
import { emptyUpdateStatus } from './updateStatus';
import type { UpdateInfo, UpdateStatus } from './updateStatus';

// 类型与空状态放在纯模块里，便于单元测试直接导入（不加载 react-native）。
export type { UpdateInfo, UpdateStatus } from './updateStatus';
export { emptyUpdateStatus } from './updateStatus';
const native = NativeModules.ChronoflowUpdater as undefined | { start: (url: string, hash: string, size: number) => Promise<void>; pause: () => Promise<void>; status: () => Promise<UpdateStatus>; install: (hash: string, size: number) => Promise<'permission' | 'opened'> };
export const updateSupported = Platform.OS === 'android' && !!native;
export async function getUpdateInfo(): Promise<UpdateInfo> {
  const response = await fetch(`${API_URL}/app/version?platform=android`, { headers: { 'Cache-Control': 'no-cache' } });
  if (!response.ok) throw new Error('无法检查更新');
  const info = await response.json() as UpdateInfo;
  if (info.platform !== 'android' || typeof info.version !== 'string' || typeof info.notes !== 'string' || !Number.isSafeInteger(info.version_code) || info.version_code < 1 || !/^https:\/\/chronocloud\.top\/downloads\/[^?#]+\.apk$/.test(info.download_url) || !/^[0-9a-f]{64}$/.test(info.sha256) || !Number.isSafeInteger(info.size_bytes) || info.size_bytes < 1 || info.size_bytes > 500_000_000) throw new Error('更新信息无效');
  return info;
}
export async function updateStatus() { return native ? native.status() : emptyUpdateStatus; }
export async function startUpdate(info: UpdateInfo) { if (!native) throw new Error('当前安装包不支持此更新方式'); await native.start(info.download_url, info.sha256, info.size_bytes); }
export async function pauseUpdate() { if (native) await native.pause(); }
// 安装时把期望的哈希与大小交给原生层复核：即使 JS 状态被旧数据污染，原生也不会安装与请求版本不符的包。
export async function installUpdate(info: UpdateInfo) { if (!native) throw new Error('当前安装包不支持此更新方式'); return native.install(info.sha256, info.size_bytes); }
