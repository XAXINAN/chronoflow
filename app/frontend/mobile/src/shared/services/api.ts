import { DEFAULT_PAGE_LIMIT, parsePageMeta } from '../domain/pagination';
import type { PageMeta } from '../domain/pagination';

export const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://chronocloud.top/api';

/** Default request timeout. React Native's fetch has no timeout of its own. */
export const REQUEST_TIMEOUT_MS = 15_000;

export const TIMEOUT_MESSAGE = '网络超时，请检查网络后重试';

/**
 * 会话失效的统一出口。AppContent 在挂载时注册回调，收到 401 或账号停用响应时清理本地会话并回到登录页。
 * 这里不直接依赖 React，避免服务层与 UI 层循环引用。
 */
type UnauthorizedHandler = (token: string, code?: string) => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;
let unauthorizedHandledFor: string | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
  unauthorizedHandledFor = null;
}

/** 只对同一凭证触发一次，避免并发请求同时 401 时反复清会话。 */
function notifyUnauthorized(token: string, code?: string) {
  const key = token;
  if (unauthorizedHandledFor === key) return;
  unauthorizedHandledFor = key;
  unauthorizedHandler?.(token, code);
}

export function handleAuthenticationFailure(status: number, detail: unknown, token?: string, code?: unknown) {
  if (token && (status === 401 || (status === 403 && (code === 'account_disabled' || detail === 'Account disabled')))) notifyUnauthorized(token, typeof code === 'string' ? code : undefined);
}

export type FieldError = { field: string; message: string };

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: FieldError[];
  readonly code?: string;
  constructor(status: number, message: string, fieldErrors: FieldError[] = [], code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.code = code;
  }
  /** 网络不可达 / 超时 / 被取消 —— 与业务错误区分，便于 UI 提示"检查网络"。 */
  get isNetworkError() { return this.status === 0; }
  get isTimeout() { return this.status === 0 && this.message === TIMEOUT_MESSAGE; }
  get isUnauthorized() { return this.status === 401 || (this.status === 403 && (this.code === 'account_disabled' || this.message === 'Account disabled')); }
}

/** 把 FastAPI 的 422 结构（detail: [{loc, msg}]）转成字段级错误，不再丢弃。 */
function parseFieldErrors(detail: unknown): FieldError[] {
  if (!Array.isArray(detail)) return [];
  return detail.flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const record = item as { loc?: unknown; msg?: unknown };
    // 后端也可能返回 loc=["body"] 的整条请求错误；这类错误没有字段名，但必须保留 msg。
    const location = Array.isArray(record.loc) ? record.loc : [];
    const field = location.filter(part => typeof part === 'string' && part !== 'body' && part !== 'query').pop()
      ?? location.filter(part => typeof part === 'string').pop()
      ?? '';
    return [{ field, message: typeof record.msg === 'string' ? record.msg : '格式不正确' }];
  });
}

function messageFor(status: number, detail: unknown, fieldErrors: FieldError[]): string {
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (fieldErrors.length) return fieldErrors[0].message;
  if (status === 401) return '登录已失效，请重新登录';
  if (status === 403) return '没有执行此操作的权限';
  if (status === 404) return '内容不存在或已被删除';
  if (status === 409) return '数据已变化，请刷新后重试';
  if (status === 429) return '操作过于频繁，请稍后再试';
  if (status >= 500) return '服务暂时不可用，请稍后重试';
  return '请求失败，请稍后重试';
}

export type ApiOptions = RequestInit & {
  /** 覆盖默认超时（毫秒）。传 0 表示不超时。 */
  timeoutMs?: number;
};

export type MergedAbort = {
  signal: AbortSignal;
  /** 本次中止是否由超时触发（区别于调用方主动取消）。 */
  timedOut: () => boolean;
  cleanup: () => void;
};

/**
 * 把调用方传入的 AbortSignal 与本函数的超时 signal 合并成一个 signal。
 * 所有直连 fetch 的地方（api / 上传）统一走这里，避免各自拼 controller。
 */
export function mergeAbortSignals(timeoutMs: number, outerSignal?: AbortSignal | null): MergedAbort {
  const controller = new AbortController();
  let didTimeOut = false;
  const timer = timeoutMs > 0
    ? setTimeout(() => { didTimeOut = true; controller.abort(); }, timeoutMs)
    : null;
  const onAbort = () => controller.abort();
  if (outerSignal?.aborted) controller.abort();
  else outerSignal?.addEventListener('abort', onAbort);
  return {
    signal: controller.signal,
    timedOut: () => didTimeOut,
    cleanup: () => {
      if (timer !== null) clearTimeout(timer);
      outerSignal?.removeEventListener('abort', onAbort);
    },
  };
}

/** 发送请求并同时返回响应对象（分页需要读取响应头）。 */
async function send<T>(path: string, token: string | undefined, init: ApiOptions): Promise<{ data: T; response: Response }> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, signal: outerSignal, ...rest } = init;
  const merged = mergeAbortSignals(timeoutMs, outerSignal);

  let response: Response;
  let data: unknown;
  try {
    const headers = new Headers(rest.headers);
    if (!(rest.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    response = await fetch(`${API_URL}${path}`, {
      ...rest,
      signal: merged.signal,
      headers,
    });
    try {
      data = await response.json();
    } catch (error) {
      if (merged.signal.aborted) throw error;
      data = {};
    }
  } catch (error) {
    if (merged.timedOut()) throw new ApiError(0, TIMEOUT_MESSAGE);
    // 外部主动取消保持原样抛出，交由调用方判断。
    if (outerSignal?.aborted) throw error;
    throw new ApiError(0, '网络连接不可用，请检查网络后重试');
  } finally {
    merged.cleanup();
  }

  if (!response.ok) {
    const body = data as { detail?: unknown; code?: unknown } | null;
    const detail = body?.detail;
    const code = typeof body?.code === 'string' ? body.code : undefined;
    const fieldErrors = parseFieldErrors(detail);
    handleAuthenticationFailure(response.status, detail, token, code);
    throw new ApiError(response.status, messageFor(response.status, detail, fieldErrors), fieldErrors, code);
  }
  return { data: data as T, response };
}

export async function api<T>(path: string, token?: string, init: ApiOptions = {}): Promise<T> {
  const { data } = await send<T>(path, token, init);
  return data;
}

export type ApiPage<T> = { data: T; page: PageMeta };

/**
 * 列表分页请求。
 *
 * 服务端保持 JSON 数组响应，分页信息在响应头（X-Total-Count / X-Limit / X-Offset / X-Has-More）。
 * 调用方必须处理 `page.hasMore`，见 `shared/domain/pagination.ts`。
 */
export async function apiPage<T>(
  path: string,
  token: string | undefined,
  init: ApiOptions = {},
  fallback: { offset?: number; limit?: number } = {},
): Promise<ApiPage<T>> {
  const { data, response } = await send<T>(path, token, init);
  const count = Array.isArray(data) ? data.length : 0;
  const offset = fallback.offset ?? 0;
  const limit = fallback.limit ?? DEFAULT_PAGE_LIMIT;
  return { data, page: parsePageMeta(response.headers, { count, offset, limit }) };
}

/**
 * 直传对象存储的预签名 PUT。仍由 shared/services 统一持有 fetch 边界，
 * 调用方只处理业务结果。失败（含超时/中止）返回 false。
 */
export async function uploadToPresignedUrl(
  url: string,
  method: string,
  headers: Record<string, string>,
  body: Blob,
  timeoutMs = 120_000,
  signal?: AbortSignal,
): Promise<boolean> {
  const merged = mergeAbortSignals(timeoutMs, signal);
  try {
    const response = await fetch(url, { method, headers, body, signal: merged.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    merged.cleanup();
  }
}

/** 地图搜索只发送用户输入到已配置的高德安全代理，不携带账户令牌。 */
export async function searchMapPlaces(keyword: string, signal: AbortSignal): Promise<Array<{ name: string; address: string; latitude: number; longitude: number }>> {
  const host = (process.env.EXPO_PUBLIC_AMAP_SERVICE_HOST || '').trim().replace(/\/$/, '');
  const key = (process.env.EXPO_PUBLIC_AMAP_KEY || '').trim();
  if (!host.startsWith('https://') || !key) throw new Error('地图搜索暂不可用');
  const query = new URLSearchParams({ platform: 'JS', s: 'rsv3', key, keywords: keyword, city: '全国', offset: '8', page: '1' });
  const response = await fetch(`${host}/v3/place/text?${query.toString()}`, { signal });
  if (!response.ok) throw new Error('地图搜索暂不可用');
  const data = await response.json() as { status?: string; pois?: Array<{ name?: unknown; address?: unknown; cityname?: unknown; location?: unknown }> };
  if (data.status !== '1' || !Array.isArray(data.pois)) throw new Error('地图搜索暂不可用');
  return data.pois.flatMap(poi => {
    if (typeof poi.location !== 'string' || typeof poi.name !== 'string') return [];
    const parts = poi.location.split(',');
    if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) return [];
    const [longitude, latitude] = parts.map(Number);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return [];
    return [{ name: poi.name, address: typeof poi.address === 'string' ? poi.address : typeof poi.cityname === 'string' ? poi.cityname : '', latitude, longitude }];
  });
}
