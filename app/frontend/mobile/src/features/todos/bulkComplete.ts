/**
 * 批量完成待办的结果分类与提示文案（纯函数，便于单元测试）。
 *
 * 必须区分三种结果：
 *  - completed：已标记完成
 *  - gone：服务端已不存在（404，可能已在其他设备删除）——不是"成功"，但也不该重试
 *  - failed：网络 / 权限 / 其他错误，未处理
 * 以及列表刷新是否成功；旧实现把 404 当成功、刷新失败静默忽略，用户会误以为全部完成。
 */
export type BulkCompleteOutcome = {
  attempted: number;
  completed: number[];
  gone: number[];
  failed: number[];
  /** 操作后列表是否刷新成功。 */
  refreshed: boolean;
};

export type BulkCompleteReport = {
  title: string;
  message: string;
  /** 失败条目是否继续保留选中，方便用户重试。 */
  keepSelection: boolean;
  /** 是否退出批量选择模式。 */
  closeSelection: boolean;
};

export function summarizeBulkComplete(outcome: BulkCompleteOutcome): BulkCompleteReport {
  const { completed, gone, failed, refreshed } = outcome;
  const allSettled = failed.length === 0 && gone.length === 0;

  if (allSettled && refreshed) {
    return {
      title: '已标记完成',
      message: `已将 ${completed.length} 条待办标记为已完成。`,
      keepSelection: false,
      closeSelection: true,
    };
  }

  const lines: string[] = [`已完成 ${completed.length} 条。`];
  if (gone.length) lines.push(`${gone.length} 条在服务器上已不存在（可能已在其他设备删除）。`);
  if (failed.length) lines.push(`${failed.length} 条未处理，请检查网络或权限后重试。`);
  if (!refreshed) lines.push('列表暂未刷新，请稍后重新打开应用查看最新状态。');

  return {
    title: failed.length || !refreshed ? '批量完成未全部成功' : '批量完成结果',
    message: lines.join('\n'),
    keepSelection: failed.length > 0,
    closeSelection: failed.length === 0 && gone.length > 0 && refreshed,
  };
}
