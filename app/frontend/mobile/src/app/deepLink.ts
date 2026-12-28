import type { RouteInput } from './navigation';

export type DeepLinkFocus = {
  kind: 'event' | 'todo';
  source: 'personal' | 'group';
  id: number;
  occurrenceDate?: string;
};

export type DeepLinkTarget = {
  route: RouteInput;
  date: string | null;
  focus: DeepLinkFocus | null;
  groupInviteCode?: string;
};

/**
 * Android 的 task base intent 会在进程存活期间持续作为 getInitialURL 返回。
 * AppContent 因会话清理重挂载时只能读取一次，避免把旧深链重新执行一遍。
 */
export function createSingleUseInitialUrlReader(load: () => Promise<string | null>) {
  let consumed = false;
  return () => {
    if (consumed) return Promise.resolve(null);
    consumed = true;
    try {
      return Promise.resolve(load());
    } catch (error) {
      return Promise.reject(error);
    }
  };
}

const SCHEME_PREFIX = /^(?:chronoflow|exp\+chronoflow|chronocloud|exp\+chronocloud):\/\//i;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const FOCUS_PATTERN = /^(personal)-(event|todo):([1-9]\d*)$/;
const GROUP_FOCUS_PATTERN = /^group-(event|todo):([1-9]\d*)(?::(\d{4}-\d{2}-\d{2}))?$/;
const INVITE_CODE_PATTERN = /^[A-Za-z0-9_-]{4,32}$/;

function decodePart(value: string): string | null {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return null;
  }
}

function validDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function parseFocus(value: string | null): DeepLinkFocus | null {
  if (!value) return null;
  const groupMatch = GROUP_FOCUS_PATTERN.exec(value);
  if (groupMatch) {
    const id = Number(groupMatch[2]);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    const kind = groupMatch[1] as DeepLinkFocus['kind'];
    const occurrenceDate = groupMatch[3];
    if (kind === 'event') {
      if (!occurrenceDate || !validDate(occurrenceDate)) return null;
      return { source: 'group', kind, id, occurrenceDate };
    }
    if (occurrenceDate) return null;
    return { source: 'group', kind, id };
  }
  const match = FOCUS_PATTERN.exec(value);
  if (!match) return null;
  const id = Number(match[3]);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return {
    source: match[1] as DeepLinkFocus['source'],
    kind: match[2] as DeepLinkFocus['kind'],
    id,
  };
}

function routeForFocus(focus: DeepLinkFocus): RouteInput {
  if (focus.source === 'group') return { tab: '群组' };
  if (focus.kind === 'event') return { tab: '日历' };
  return { tab: '待办' };
}

/**
 * 解析任务条/通知打开 App 的深链。
 *
 * 只接受应用自己的 scheme 和已知页面，不把标题、备注等用户内容放进 URL。
 * 访问了无法识别或参数不完整的链接时返回 null，导航保持原状。
 */
export function parseDeepLink(raw: string | null | undefined): DeepLinkTarget | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!SCHEME_PREFIX.test(value)) return null;

  const body = value.replace(SCHEME_PREFIX, '').split('#', 1)[0];
  const queryIndex = body.indexOf('?');
  const pathPart = queryIndex >= 0 ? body.slice(0, queryIndex) : body;
  const queryPart = queryIndex >= 0 ? body.slice(queryIndex + 1) : '';
  const rawSegments = pathPart.split('/').filter(Boolean);
  const segments: string[] = [];
  for (const segment of rawSegments) {
    const decoded = decodePart(segment);
    if (decoded === null) return null;
    segments.push(decoded.toLowerCase());
  }
  const host = segments.shift();
  if (!host) return null;

  const query = new Map<string, string>();
  for (const pair of queryPart.split('&')) {
    if (!pair) continue;
    const separator = pair.indexOf('=');
    const rawKey = separator >= 0 ? pair.slice(0, separator) : pair;
    const rawValue = separator >= 0 ? pair.slice(separator + 1) : '';
    const key = decodePart(rawKey);
    const decodedValue = decodePart(rawValue);
    if (key === null || decodedValue === null) return null;
    if (!query.has(key)) query.set(key, decodedValue);
  }

  if ((host === 'group' || host === 'groups') && segments.length === 1 && segments[0] === 'join') {
    const rawCode = query.get('code')?.trim() ?? '';
    if (!INVITE_CODE_PATTERN.test(rawCode)) return null;
    return {
      route: { tab: '群组', groupSubpage: '加入群组' },
      date: null,
      focus: null,
      groupInviteCode: rawCode.toUpperCase(),
    };
  }

  let route: RouteInput;
  if (host === 'calendar' || host === 'tasks' || host === 'home') {
    route = { tab: '日历' };
  } else if (host === 'todos' || host === 'todo') {
    route = { tab: '待办' };
  } else if ((host === 'group' || host === 'groups') && segments.length === 0) {
    route = { tab: '群组' };
  } else {
    return null;
  }

  let date: string | null = null;
  const dateRaw = query.get('date');
  if (dateRaw !== undefined) {
    const normalized = dateRaw.trim();
    if (!validDate(normalized)) return null;
    date = normalized;
  }

  let focus: DeepLinkFocus | null = null;
  const focusRaw = query.get('focus');
  if (focusRaw !== undefined) {
    focus = parseFocus(focusRaw.trim());
    if (!focus) return null;
    route = routeForFocus(focus);
  }

  return { route, date, focus };
}
