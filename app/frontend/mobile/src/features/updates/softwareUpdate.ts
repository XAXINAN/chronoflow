import { NativeModules, Platform } from 'react-native';
import { API_URL } from '../../shared/services/api';

export type UpdateInfo = { platform: 'android'; version: string; version_code: number; download_url: string; sha256: string; size_bytes: number; notes: string };
export type UpdateStatus = { state: 'idle' | 'downloading' | 'paused' | 'failed' | 'complete'; downloaded: number; total: number; url: string; hash: string; error: string };
export const emptyUpdateStatus: UpdateStatus = { state: 'idle', downloaded: 0, total: 0, url: '', hash: '', error: '' };
const native = NativeModules.ChronoflowUpdater as undefined | { start: (url: string, hash: string, size: number) => Promise<void>; pause: () => Promise<void>; status: () => Promise<UpdateStatus>; install: () => Promise<'permission' | 'opened'> };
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
export async function installUpdate() { if (!native) throw new Error('当前安装包不支持此更新方式'); return native.install(); }
