import type { AdminRole } from '../models/api';

/** 平台工作台分区；与导航和权限判断共用同一组标识。 */
export type PlatformSection = 'accounts' | 'admins' | 'audit';

/** 后端 /platform/** 接口要求 super_admin；前端的权限表是唯一的界面准入来源。 */
export type PlatformCapability = 'platform.accounts' | 'platform.admins' | 'platform.audit';

const ROLE_CAPABILITIES: Readonly<Record<AdminRole, readonly PlatformCapability[]>> = {
  super_admin: ['platform.accounts', 'platform.admins', 'platform.audit'],
  platform_admin: [],
};

const SECTION_CAPABILITIES: Readonly<Record<PlatformSection, PlatformCapability>> = {
  accounts: 'platform.accounts',
  admins: 'platform.admins',
  audit: 'platform.audit',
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
