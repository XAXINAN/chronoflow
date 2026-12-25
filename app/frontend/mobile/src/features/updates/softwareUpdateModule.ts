import { getNativeModule, isAndroid } from '../../shared/native/reactNative';
import { parseUpdateStatus } from '../../shared/native/contracts';
import type { UpdaterNativeModule } from '../../shared/native/contracts';
import { emptyUpdateStatus } from './updateStatus';
import { selectDelta } from './deltaPolicy';
import type { UpdateInfo, UpdateStatus } from './updateStatus';

// 类型与空状态放在纯模块里，便于单元测试直接导入（不加载 react-native）。
export type { UpdateInfo, UpdateStatus } from './updateStatus';
export { emptyUpdateStatus } from './updateStatus';
export { getUpdateInfo } from './softwareUpdateService';

const native: UpdaterNativeModule | null = isAndroid() ? getNativeModule('ChronoflowUpdater') : null;
export const updateSupported = !!native;

export async function updateStatus(): Promise<UpdateStatus> {
  if (!native) return emptyUpdateStatus;
  return parseUpdateStatus(await native.status()) ?? emptyUpdateStatus;
}

/** 读取本机已安装 APK 的 SHA-256；读不到（非 Android 或原生缺失/失败）返回 null。 */
export async function installedApkSha256(): Promise<string | null> {
  if (!native || !native.installedApkSha256) return null;
  try {
    const value = await native.installedApkSha256();
    return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

export async function startUpdate(info: UpdateInfo, currentVersion: number, installedBaseSha256: string | null = null) {
  if (!native) throw new Error('当前安装包不支持此更新方式');
  const base = installedBaseSha256 ?? await installedApkSha256();
  const delta = selectDelta(info.deltas, currentVersion, info.size_bytes, base);
  if (delta && native.startDelta) {
    try {
      await native.startDelta(info.download_url, info.sha256, info.size_bytes, delta.download_url, delta.sha256, delta.size_bytes, delta.base_sha256);
    } catch {
      await native.start(info.download_url, info.sha256, info.size_bytes);
    }
  } else {
    await native.start(info.download_url, info.sha256, info.size_bytes);
  }
}

export async function pauseUpdate() {
  if (native) await native.pause();
}

// 安装时把期望的哈希与大小交给原生层复核：即使 JS 状态被旧数据污染，原生也不会安装与请求版本不符的包。
export async function installUpdate(info: UpdateInfo) {
  if (!native) throw new Error('当前安装包不支持此更新方式');
  return native.install(info.sha256, info.size_bytes);
}
