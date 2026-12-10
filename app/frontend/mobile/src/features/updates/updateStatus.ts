/**
 * 更新相关的纯数据类型与空状态。
 *
 * 单独成文件是为了让 `updateBinding.ts` 这类纯逻辑可以在 Node 测试里直接导入，
 * 而不触发 `react-native` 原生模块的加载。
 */
export type UpdateInfo = {
  platform: 'android';
  version: string;
  version_code: number;
  download_url: string;
  sha256: string;
  size_bytes: number;
  notes: string;
};

export type UpdateStatus = {
  state: 'idle' | 'downloading' | 'paused' | 'failed' | 'complete';
  downloaded: number;
  total: number;
  url: string;
  hash: string;
  error: string;
};

export const emptyUpdateStatus: UpdateStatus = { state: 'idle', downloaded: 0, total: 0, url: '', hash: '', error: '' };
