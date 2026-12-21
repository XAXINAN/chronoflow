import { getNativeModule, isAndroid } from '../../shared/native/reactNative';
import { parseUpdateStatus } from '../../shared/native/contracts';
import type { UpdaterNativeModule } from '../../shared/native/contracts';
import { emptyUpdateStatus } from './updateStatus';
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

export async function startUpdate(info: UpdateInfo) {
  if (!native) throw new Error('当前安装包不支持此更新方式');
  await native.start(info.download_url, info.sha256, info.size_bytes);
}

export async function pauseUpdate() {
  if (native) await native.pause();
}

// 安装时把期望的哈希与大小交给原生层复核：即使 JS 状态被旧数据污染，原生也不会安装与请求版本不符的包。
export async function installUpdate(info: UpdateInfo) {
  if (!native) throw new Error('当前安装包不支持此更新方式');
  return native.install(info.sha256, info.size_bytes);
}
