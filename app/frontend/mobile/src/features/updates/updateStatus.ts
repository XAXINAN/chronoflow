/**
 * 更新相关的纯数据类型与空状态。
 *
 * 单独成文件是为了让 `updateBinding.ts` 这类纯逻辑可以在 Node 测试里直接导入，
 * 而不触发 `react-native` 原生模块的加载。UpdateStatus 契约集中在 shared/native/contracts.ts。
 */
import type { DeltaInfo } from './deltaPolicy';
import { EMPTY_UPDATE_STATUS } from '../../shared/native/contracts';
import type { UpdateStatus } from '../../shared/native/contracts';

export type { UpdateStatus } from '../../shared/native/contracts';

export type UpdateInfo = {
  platform: 'android';
  version: string;
  version_code: number;
  download_url: string;
  sha256: string;
  size_bytes: number;
  notes: string;
  deltas?: DeltaInfo[];
};

export const emptyUpdateStatus: UpdateStatus = EMPTY_UPDATE_STATUS;
