import { classifySessionFailure, type SessionInvalidReason } from '../domain/session';

// 生产环境由 nginx 把 /api 反代到 API 容器（同源，避免 CORS）；本地开发默认直连 8000。
const API = import.meta.env?.VITE_API_URL ?? '/api';

/** 请求超时。浏览器 fetch 无默认超时，卡死的请求会让面板永远停留在"加载中"。 */
const REQUEST_TIMEOUT_MS = 20_000;

export type FieldError = { field: string; message: string };

export class AdminApiError extends Error {
  readonly status: number;
  readonly fieldErrors: FieldError[];
  /** 非空表示这是「认证/会话失效」，调用方应清理本地会话；普通 403 保持 null。 */
  readonly sessionReason: SessionInvalidReason | null;
  constructor(status: number, message: string, fieldErrors: FieldError[] = [], sessionReason: SessionInvalidReason | null = null) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.sessionReason = sessionReason;
  }
  get isNetworkError() { return this.status === 0; }
  get isTimeout() { return this.status === 0 && this.message === TIMEOUT_MESSAGE; }
  /** 401 或已识别的停用/租户失效 403；普通权限不足返回 false。 */
  get isSessionInvalid() { return this.sessionReason !== null || this.status === 401; }
}

export const TIMEOUT_MESSAGE = '请求超时，请稍后重试';

/**
 * 全局会话失效出口：由 useAdminSession 注册。
 * 只有 401 或已识别的停用/租户失效 403 才会触发，普通权限不足不会清会话。
 */
export type SessionInvalidHandler = (invalid: { token: string; reason: SessionInvalidReason }) => void;
let sessionInvalidHandler: SessionInvalidHandler | null = null;
let notifiedToken: string | null = null;

export function setSessionInvalidHandler(handler: SessionInvalidHandler | null) {
  sessionInvalidHandler = handler;
  notifiedToken = null;
}

/** 兼容旧调用/测试的 401 出口别名，任一已识别的会话失效都会触发。 */
export function setUnauthorizedHandler(handler: ((token: string) => void) | null) {
  setSessionInvalidHandler(handler ? ({ token }) => handler(token) : null);
}

function notifySessionInvalid(token: string, reason: SessionInvalidReason) {
  // 并发请求同时失效时，同一凭证只处理一次。
  if (notifiedToken === token) return;
  notifiedToken = token;
  sessionInvalidHandler?.({ token, reason });
}

/** 把 FastAPI 的 422 detail 转成字段级错误，避免丢失"哪个字段错了"。 */
function parseFieldErrors(detail: unknown): FieldError[] {
  if (!Array.isArray(detail)) return [];
  const errors: FieldError[] = [];
  for (const item of detail) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { loc?: unknown; msg?: unknown };
    if (!Array.isArray(record.loc)) continue;
    const field = record.loc.filter((part): part is string => typeof part === 'string' && part !== 'body' && part !== 'query').pop();
    if (!field) continue;
    errors.push({ field, message: typeof record.msg === 'string' ? record.msg : '格式不正确' });
  }
  return errors;
}

function messageFor(status: number, detail: unknown, fieldErrors: FieldError[]): string {
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (fieldErrors.length) return `${fieldErrors[0].field}：${fieldErrors[0].message}`;
  if (status === 401) return '登录已失效，请重新登录';
  if (status === 403) return '没有执行此操作的权限';
  if (status === 404) return '记录不存在或已被删除';
  if (status === 409) return '数据已被他人修改，请刷新后重试';
  if (status === 413) return '上传内容过大，请检查文件大小限制';
  if (status === 429) return '操作过于频繁，请稍后再试';
  if (status >= 500) return '服务暂时不可用，请稍后重试';
  return '请求失败，请稍后重试';
}

let tokenProvider: () => string = () => '';

export function setTokenProvider(provider: () => string) {
  tokenProvider = provider;
}

export type RequestOptions = RequestInit & { timeoutMs?: number };

export async function request<T>(path: string, init: RequestOptions = {}, token = tokenProvider()): Promise<T> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, signal: outerSignal, ...rest } = init;
  const controller = new AbortController();
  let timedOut = false;
  const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : null;
  const onAbort = () => controller.abort();
  if (outerSignal?.aborted) controller.abort();
  else outerSignal?.addEventListener('abort', onAbort);

  let response: Response;
  let payload: unknown;
  try {
    const headers = new Headers(rest.headers);
    if (!(rest.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    response = await fetch(`${API}${path}`, {
      ...rest,
      signal: controller.signal,
      headers,
    });
    try {
      payload = await response.json();
    } catch (error) {
      if (controller.signal.aborted) throw error;
      payload = {};
    }
  } catch (error) {
    if (timedOut) throw new AdminApiError(0, TIMEOUT_MESSAGE);
    if (outerSignal?.aborted) throw error;
    throw new AdminApiError(0, '网络连接不可用，请检查网络后重试');
  } finally {
    if (timer !== null) clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onAbort);
  }

  if (!response.ok) {
    const body = payload as { detail?: unknown; code?: unknown } | null;
    const detail = body?.detail;
    const fieldErrors = parseFieldErrors(detail);
    const sessionReason = classifySessionFailure({
      status: response.status,
      code: typeof body?.code === 'string' ? body.code : null,
      detail: typeof detail === 'string' ? detail : null,
    });
    if (sessionReason && token) notifySessionInvalid(token, sessionReason);
    throw new AdminApiError(response.status, messageFor(response.status, detail, fieldErrors), fieldErrors, sessionReason);
  }
  return payload as T;
}

export const api = {
  get: <T>(path: string, token?: string) => request<T>(path, {}, token),
  post: <T>(path: string, body?: unknown, token?: string) => request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }, token),
  postFile: <T>(path: string, file: File, token?: string) => {
    const data = new FormData();
    data.append('file', file);
    // 上传大文件需要更长的超时。
    return request<T>(path, { method: 'POST', body: data, timeoutMs: 120_000 }, token);
  },
  put: <T>(path: string, body?: unknown, token?: string) => request<T>(path, { method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) }, token),
  patch: <T>(path: string, body?: unknown, token?: string) => request<T>(path, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) }, token),
  del: <T>(path: string, token?: string) => request<T>(path, { method: 'DELETE' }, token),
};
