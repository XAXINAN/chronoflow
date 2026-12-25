import type { AdminMe, LoginResult } from '../../shared/models/api';
import { api } from '../../shared/services/api';

/** 登录/登出/当前账号等会话接口，集中为 feature 控制器；页面与装配层不直接触碰请求层。 */
export function login(username: string, password: string): Promise<LoginResult> {
  return api.post<LoginResult>('/admin/login', { username, password }, '');
}

export function getMe(token: string): Promise<AdminMe> {
  return api.get<AdminMe>('/admin/me', token);
}

export function logout(token: string): Promise<unknown> {
  return api.post('/admin/logout', undefined, token);
}
