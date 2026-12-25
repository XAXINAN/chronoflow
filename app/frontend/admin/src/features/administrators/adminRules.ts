import { requiresTypedConfirmationFor } from '../../shared/domain/permissions';
import type { AdminMe, PlatformAdmin } from '../../shared/models/api';

export const ADMIN_USERNAME_MIN_LENGTH = 3;
export const ADMIN_PASSWORD_MIN_LENGTH = 12;

/** 当前登录管理员不能停用自己；后端也会拒绝，这里用于隐藏操作入口。 */
export function canChangeAdminStatus(me: AdminMe, admin: PlatformAdmin): boolean {
  return me.id !== admin.id;
}

/** 停用超级管理员属于高危操作，需要原样输入账号名二次确认（由能力/动作表统一判定）。 */
export function requiresTypedConfirmation(admin: PlatformAdmin, disabling: boolean): boolean {
  return disabling && requiresTypedConfirmationFor('platform.admins.disable', admin.role);
}

export function validateNewAdmin(username: string, password: string): string | null {
  if (username.trim().length < ADMIN_USERNAME_MIN_LENGTH || password.length < ADMIN_PASSWORD_MIN_LENGTH) {
    return `账号至少 ${ADMIN_USERNAME_MIN_LENGTH} 个字符，密码至少 ${ADMIN_PASSWORD_MIN_LENGTH} 位`;
  }
  return null;
}
