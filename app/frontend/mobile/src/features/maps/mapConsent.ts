/**
 * 地图 / 地点搜索的应用内告知与同意（纯函数，便于单元测试）。
 *
 * 所有会加载高德脚本、请求定位或发送搜索词的入口（日历地点搜索、日历地图选点、
 * 待办地点选点）都必须经过同一个决定函数，避免某个新入口绕过同意流程。
 */

export const MAP_CONSENT_KEY = 'chronoflow-amap-consent-v2';
export const MAP_CONSENT_VALUE = '1';

export type MapEntry = 'calendar-search' | 'calendar-picker' | 'todo-picker' | 'recognition-picker';

export type MapEntryDecision =
  | { action: 'open'; entry: MapEntry }
  | { action: 'prompt'; entry: MapEntry };

/** 未同意时一律先展示说明；同意后所有入口直接打开。 */
export function decideMapEntry(accepted: boolean, entry: MapEntry): MapEntryDecision {
  return accepted ? { action: 'open', entry } : { action: 'prompt', entry };
}

/** 本地保存的值只有 '1' 代表同意；其余（缺失、脏数据、撤回后清空）都视为未同意。 */
export function parseMapConsent(raw: string | null | undefined): boolean {
  return raw === MAP_CONSENT_VALUE;
}
