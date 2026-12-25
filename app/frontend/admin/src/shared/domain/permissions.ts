import type { AdminRole } from '../models/api';

/** 平台工作台分区；与导航和权限判断共用同一组标识。 */
export type PlatformSection = 'accounts' | 'admins' | 'audit' | 'announcements' | 'app_versions';

/** 后端 /platform/** 接口要求 super_admin；前端的权限表是唯一的界面准入来源。 */
export type PlatformCapability = 'platform.accounts' | 'platform.admins' | 'platform.audit' | 'platform.announcements' | 'platform.app_versions';

/** 管理动作；权限表同时决定动作可见性与高危二次确认，避免在页面里直接比较角色。 */
export type PlatformAction = 'platform.admins.disable';

const ROLE_CAPABILITIES: Readonly<Record<AdminRole, readonly PlatformCapability[]>> = {
  super_admin: ['platform.accounts', 'platform.admins', 'platform.audit', 'platform.announcements', 'platform.app_versions'],
  platform_admin: ['platform.announcements', 'platform.app_versions'],
};

const SECTION_CAPABILITIES: Readonly<Record<PlatformSection, PlatformCapability>> = {
  accounts: 'platform.accounts',
  admins: 'platform.admins',
  audit: 'platform.audit',
  announcements: 'platform.announcements',
  app_versions: 'platform.app_versions',
};

/** 高危动作表：value 是需要「原样输入账号名二次确认」的目标角色（TR-ADMIN-03）。 */
const TYPED_CONFIRMATION_ACTIONS: Readonly<Record<PlatformAction, readonly AdminRole[]>> = {
  'platform.admins.disable': ['super_admin'],
};

export function capabilitiesFor(role: AdminRole): readonly PlatformCapability[] {
  return ROLE_CAPABILITIES[role] ?? [];
}

export function hasCapability(role: AdminRole, capability: PlatformCapability): boolean {
  return capabilitiesFor(role).includes(capability);
}

export function canAccessSection(role: AdminRole, section: PlatformSection): boolean {
  return hasCapability(role, SECTION_CAPABILITIES[section]);
}

export function canAccessPlatform(role: AdminRole): boolean {
  return capabilitiesFor(role).length > 0;
}

/** 该动作作用于给定角色时，是否需要原样输入账号名二次确认。 */
export function requiresTypedConfirmationFor(action: PlatformAction, role: AdminRole): boolean {
  return TYPED_CONFIRMATION_ACTIONS[action]?.includes(role) ?? false;
}
