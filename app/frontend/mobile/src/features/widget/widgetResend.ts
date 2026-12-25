/** 桌面组件待办补发到服务端的结果（Android 原生队列）。 */
export type PendingResendOutcome = {
  id: number;
  /** 补发成功。 */
  ok: boolean;
  /** 服务端返回 404：待办已被其他设备删除，视为已处理。 */
  notFound?: boolean;
};

/**
 * 只有成功（或已 404 删除）的待办才从原生队列移除；
 * 网络/服务失败保留在队列里，等待下次回到前台重试。
 */
export function pendingIdsToClear(outcomes: readonly PendingResendOutcome[]): number[] {
  return outcomes
    .filter(outcome => outcome.ok === true || outcome.notFound === true)
    .map(outcome => outcome.id);
}
