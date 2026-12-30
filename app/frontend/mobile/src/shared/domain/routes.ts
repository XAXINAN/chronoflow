/** 页面层级的路由类型：app 与 features 都只依赖这里，避免 features -> app 循环。 */
export type ProfileSubpage = '公告' | '会员' | '账号密码' | '设置' | '帮助' | '系统日历' | '桌面组件' | '任务条' | '个人资料' | '昵称修改' | '时纪号修改' | '手机号修改' | '邮箱绑定' | '实名认证' | '关于' | '个人信息清单' | '第三方共享清单';
export type CalendarSubpage = '日程编辑';
export type GroupSubpage = '添加群组' | '创建群组' | '加入群组' | '群详情' | '群通知';
export type AppTab = '日历' | '待办' | '群组' | '我的' | '统计';
export type AppRoute = { tab: AppTab; profileSubpage: ProfileSubpage | null; calendarSubpage: CalendarSubpage | null; groupSubpage: GroupSubpage | null };
export type RouteInput = { tab: AppTab; profileSubpage?: ProfileSubpage | null; calendarSubpage?: CalendarSubpage | null; groupSubpage?: GroupSubpage | null };
export type NavigationState = { current: AppRoute; history: AppRoute[]; direction: 'forward' | 'back' };
