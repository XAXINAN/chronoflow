export const MIN_REASON_LENGTH = 2;

/** 高危操作必须填写原因；弹窗和提交入口共用同一规则。 */
export function validateActionReason(reason: string | null | undefined): string | null {
  if (!reason || reason.trim().length < MIN_REASON_LENGTH) {
    return `请填写原因（至少 ${MIN_REASON_LENGTH} 个字符）`;
  }
  return null;
}
