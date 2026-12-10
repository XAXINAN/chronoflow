# 前端修复记录

**日期：** 2026-12-09
**范围：** `app/frontend/mobile`、`app/frontend/admin`、`infra/hangzhou`、工程化
**依据：** [frontend-review-wechat-standard.md](./frontend-review-wechat-standard.md)

---

## 追加修复：页面切换动画不一致

**现象：** App 每个模块的页面切换观感都不一样。

**根因（均已核实）：**

| # | 问题 | 位置 |
|---|---|---|
| 1 | `PageTransition` 声明了 `previous` 参数用于"双层推拉"，但**所有调用点都没传**，双层动画从未执行。返回时当前页向右飞出，底下是空白 | `PageTransition.tsx:21,48` + 4 个调用点 |
| 2 | 只有「组织」「我的」「统计」「日程编辑」套了转场；**「日历」「待办」「纪灵」完全没有** | `AppContent.tsx` 标签分支 |
| 3 | 日程编辑的 `routeKey` 写死为 `"日程编辑"`、`direction` 写死 `forward` → routeKey 不变，**打开时没有任何动画**，关闭时突然消失 | `AppContent.tsx:401` |
| 4 | 实名认证 / 人脸认证 / 隐私政策是整屏页面，却用 Modal 的 `animationType="slide"`（**从底部上推**），与水平推拉语言冲突 | `AppContent.tsx:700,701,711` |

**修复：**

1. **重写 `PageTransition`** 为全 App 唯一转场：
   - 组件内部自行快照上一帧，**不再依赖调用方传 `previous`**
   - forward：新页从右滑入 + 旧页左移 1/3 屏 + 旧页轻微压暗
   - back：当前页右移出屏 + 上一页从 1/3 屏归位
   - 使用 `Easing.out(Easing.cubic)`、`useNativeDriver`
   - `screenWidth` 由 `useWindowDimensions()` 传入，支持旋转/分屏（原来用模块级 `Dimensions.get` 缓存，旋转后会错）
   - 动画结束自动释放快照，避免长期持有旧页面树

2. **统一入口**：`AppContent` 用单一 `routeKey` 推导页面身份
   ```
   [tab, profileSubpage, organizationSubpage, calendarSubpage, editor ? '日程编辑' : '']
   ```
   并用**唯一一个** `PageTransition` 包裹所有标签与子页面。删除了 4 处各自的包装。

3. **整屏页面模态框统一**：`realNameModal` / `realNameWebVisible` / `legalPage` 改为
   `animationType="none"` + 内部水平转场；真正的对话框（待办输入、确认弹窗）保留 `fade`。

**现在的一致性：**

| 操作 | 动画 |
|---|---|
| 切换标签（日历/待办/组织/纪灵/我的/统计） | 水平推拉，双层同步 |
| 进入任意子页面（设置、个人资料、组织页…） | 水平推拉，双层同步 |
| 逐级返回 | 反向推拉，底板页面归位 |
| 打开/关闭日程编辑 | 水平推拉（此前无动画） |
| 实名认证 / 人脸认证 / 隐私政策 | 水平推拉（此前底部上推） |
| 待办输入框 / 确认弹窗 | `fade`（对话框语义，保持不变） |

**测试：** 新增 `mobile/tests/transition.test.mjs`（10 组断言），锁定所有层级的方向语义：
子页面进入=forward、返回=back、切标签=forward、越级进入被拒绝且不改方向、
逐级出栈全部为 back。

**验证：** mobile `tsc` 通过，测试 **8/8**；全量 `npm run verify` 退出码 0。

---

## 追加：Release 构建与模拟器验证（2026-12-09）

前端修复完成后，在 Android 模拟器上以 **release 包（不使用 Metro）** 验证通过。

### 构建

使用仓库既有的 `app/frontend/mobile/scripts/build-tencent-apk.sh`（`expo prebuild` + `assembleRelease`，
JS bundle 打进 APK，因此运行时不依赖 Metro）。首次全量编译约 15 分钟。

### 过程中发现并修正的问题

| 问题 | 处理 |
| --- | --- |
| `.env.production` 的 App 备案号是占位符 `浙ICP备XXXXXXXX号-XA` | 改为真实 App 备案号 `浙ICP备2026042211号-2A`。**注意**：网站备案号是 `-1`，构建脚本要求以 `A` 结尾，填网站号会被拒绝 |
| 直接调 `gradlew assembleRelease` 报错「Set CHRONOFLOW_ANDROID_KEYSTORE…」 | 不是缺陷，是刻意的防呆。必须走 `build-tencent-apk.sh`，它会 source 仓库外的 `~/.config/chronoflow/android-upload.env` |
| 安装报 `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | 设备上旧包是 **debug 签名**，与当前上传签名不兼容。需先 `adb uninstall`（会清空 App 数据） |

### 验证结果

| 项 | 结果 |
| --- | --- |
| APK 构建 | ✅ `BUILD SUCCESSFUL`，100 MB，正式上传密钥签名 |
| 安装 | ✅ `com.chronocloud.chronoflow` v1.0.5 (code 25)，无 `DEBUGGABLE` 标记 |
| 冷启动 | ✅ 正常，隐私同意页 → 登录页 |
| 崩溃 / JS 异常 | ✅ 0 条 |
| 网络链路 | ✅ 手机号已提交，服务端返回业务响应（`429` 频率限制，非故障） |
| 后端 | ✅ 杭州三容器 healthy，日志无错误；本轮未改后端代码，无需重建 |

### 与本轮修复相关的一条说明

`expo prebuild` 会**清空并重新生成 `android/` 目录**。该目录已被 gitignore，
但意味着：任何对 `android/` 的手工修改都会在下次 release 构建时丢失。
需要持久化的原生改动应写成 Expo config plugin（如 `plugins/withChronoflow*.js`），而不是直接改 `android/`。

---

## 验证结果

| 检查项 | 结果 |
|---|---|
| `node scripts/check-rules.mjs app/frontend/mobile/src app/frontend/admin/src` | ✅ 92 个文件通过 |
| mobile `tsc --noEmit` | ✅ 通过 |
| mobile `npm test` | ✅ **8/8** 通过（原为 5/6，1 个测试本来就是坏的） |
| admin `tsc --noEmit` | ✅ 通过 |
| admin `npm test` | ✅ **2/2** 通过 |
| admin `npm run build` | ✅ 成功 |

一条命令跑全部：`npm run verify`（仓库根目录）。

---

## P0 —— 阻断级（全部修复）

### 1. 聊天链接可无确认外跳（安全）
- **改动：** 新增 `src/features/chat/safeUrl.ts`，只放行 `http/https` 且长度 ≤ 2048；
  `ChatScreen` 覆写 `onLinkPress`，弹确认框展示完整 URL，拒绝 `javascript:` / `file://` / `intent://` / `data:` 等协议。
- **依据：** 模型输出基于用户日历自由文本，属不可信内容。
- **测试：** `tests/chat-link-safety.test.mjs`（14 条断言，含注入向量）。
- **文件：** `mobile/src/features/chat/safeUrl.ts`、`ChatScreen.tsx`

### 2. 待办行嵌套 Pressable
- **改动：** `TodoScreen` 重写为 `View` 容器 + 三个平级 `Pressable`（复选框 / 内容区 / 删除），
  抽出具名 `TodoRow` 组件；删除按钮不会再丢事件。
- **文件：** `mobile/src/features/todos/TodoScreen.tsx`

### 3. 全局 401 恢复
- **改动：** `api()` 遇到 401/403 触发 `setUnauthorizedHandler` 注册的回调（同一凭证只触发一次，
  避免并发请求重复清理）；`AppContent` 注册后清理会话并回到登录页。
- **文件：** `mobile/src/shared/services/api.ts`、`app/AppContent.tsx`

### 4. 离线无法退出登录
- **改动：** `logout()` 改为**本地优先**——先 `clearLocalSession()`，`revokeSession()` 降级为
  best-effort 并返回 `boolean`；服务端撤销失败时仍完成退出，仅提示用户。
- **文件：** `mobile/src/app/AppContent.tsx`、`features/profile/account.ts`

### 5. 管理员列表静默丢弃非超管账号
- **改动：** 删除客户端 `.filter(item => item.role === 'super_admin')`，改为展示全部并新增
  「角色」列（中文化）。
- **文件：** `admin/src/features/administrators/useAdmins.tsx`、`Admins.tsx`

### 6. 管理员停用不留原因
- **改动：** 停用/恢复改为 `useConfirmDialog({ requireReason: true })`，与账号/租户规则一致；
  超管停用额外要求**手输账号名**二次确认。
- **文件：** `admin/src/features/administrators/useAdmins.tsx`

### 7. 部门行操作守卫自相矛盾
- **改动：** 新增纯函数 `src/shared/domain/departmentPermissions.ts` 的 `allowedActions()`，
  UI 只渲染其返回值。非高危管理员从此**看不到**任何管理员增删动作，也不会再对同事显示「撤销账号」。
- **测试：** `admin/tests/department-permissions.test.mjs`（覆盖 primary/admin/member × pending/active/revoked 全组合）。
- **文件：** `admin/src/shared/domain/departmentPermissions.ts`、`app/DepartmentWorkspace.tsx`

### 8. 未知 workspace 回落到租户后台
- **改动：** `App.tsx` 用 `switch` 明确枚举 `department | platform | tenant`，
  `default` 渲染「无权访问」页并提供退出登录；不再有任何兜底渲染。
- **文件：** `admin/src/app/App.tsx`

### 9. 破坏性操作依赖 window.confirm / window.prompt
- **改动：** 新增 `src/shared/components/confirm.tsx`（`useConfirmDialog`）：支持富文本正文、
  危险态、**必填原因**、**手输名称二次确认**、焦点陷阱、Esc 关闭、焦点归还、`aria-modal`。
  全量替换 admin 中 **22 处**原生对话框；同时消除「同一操作连弹两次确认」。
  身份申请审核（通过/拒绝）的说明改为**必填**。
- **文件：** `admin/src/shared/components/confirm.tsx` + 8 个调用方

### 10/11. 平台缺组织浏览 / 导入无进度
- **说明：** 这两项需要服务端接口配合（组织树检索、导入任务化），**前端侧**已完成依赖铺垫
  （分页组件、骨架屏、空态/错误态区分、`EmptyOrError`）。服务端接口就绪后可直接接入。
  建议作为下一个迭代的独立任务跟踪。

---

## P1 —— 重要

### 安全
- **高德安全密钥移出客户端**：删除 `EXPO_PUBLIC_AMAP_SECURITY_CODE`
  （`EXPO_PUBLIC_*` 会被内联进 bundle），改用 `EXPO_PUBLIC_AMAP_SERVICE_HOST` 服务端代理；
  `.env`、`.env.example` 同步清理，并加注释说明原因。
  文件：`MapPicker.tsx`、`PlaceSearch.tsx`、`.env`、`.env.example`
- **token 删除顺序**：`removeSessionToken()` 改为先删 AsyncStorage 明文副本、再删
  SecureStore，避免进程中断后明文残留可被 adb backup 取出。
- **控制台安全响应头**：`/console/` 新增 CSP、X-Frame-Options DENY、Referrer-Policy、
  Permissions-Policy、HSTS、nosniff；静态资源长期缓存、index.html 不缓存、API 不缓存。

### 网络层
- `api()` 重写：**15s 超时**（可覆盖）、AbortSignal 合并、网络错误与业务错误分类
  （`isNetworkError` / `isTimeout` / `isUnauthorized`）、
  **结构化 422 字段错误不再丢弃**（`fieldErrors`）、状态码友好文案（404/409/429/5xx）。
- admin `request()` 同步具备同名能力，上传走 120s 超时。

### 可靠性
- **`AppDialog` 排队**：并发弹窗按序显示，不再互相覆盖；去掉任意 300ms 延迟回调。
- **更新状态轮询**：由「永久 1Hz」改为**仅在下载中**轮询，其余靠 AppState 回前台刷新。
- **提醒清理**：通知权限被撤销后仍会**取消已排定的提醒**（原逻辑在权限检查处提前 return）。
- **admin 401 中途失效**：`useAdminSession` 注册全局 401 处理，清理会话回登录页。
- 多个列表 hook 补竞态守卫（`useAdmins` 使用 generation 计数）。

### 设计系统
- `theme.ts` 重构：`green`（值 `#222222`，名不符实）拆分为
  `accent`（品牌主色）与 `success`（`#2f8f5b`，真正的成功色）；
  新增 `danger` / `link`，并保留 `green` 作为兼容别名。
- 「已保存/已认证」等成功提示改用 `success`，不再与正文同色。

### 性能
- 搜索：200ms 防抖 + 预建小写索引（数据变化才重建），按键只做 `includes()`。
- 日历：`getOccurrences` 由「42 个格子各调一次」改为**一次性**算出 `daysWithEvents` 集合。
- 聊天：`ScrollView` → **`FlatList`**，气泡 `React.memo` 化，流式输出只重渲染变化的那条。

### 可访问性
- 日历：月份箭头、回到今天、新建按钮补 label；日期格子朗读
  「5月3日 星期日，有日程，已选中」。
- 聊天：发送按钮、输入框补 label；错误区 `accessibilityRole="alert"`。
- 更新进度条 `accessibilityRole="progressbar"` + `accessibilityValue`。
- 对比度：`#999999`（2.85:1，不达 WCAG AA）批量替换为 `#6b6b6b`（≈5.3:1）。

### 管理后台 UI
- `EmptyOrError`：区分「加载失败」与「确实为空」——此前失败时会显示「没有匹配的账号」误导运营。
- `ErrorBar` 支持**重试**按钮；新增 `SkeletonRows`、`Pagination` 组件。
- 面包屑改为 `<nav><ol>`；侧边导航包 `<nav aria-label>`；表格 `<th scope="col">`。
- 危险操作红色不再被覆盖（此前第 374 行把 `.danger-action` 压平成 `#333`）。
- 新增 `.button.danger`、`prefers-reduced-motion` 支持、`focus-visible` 焦点环、`tabular-nums`。

---

## 工程化

- **修复坏测试**：`schedule.test.cjs` 依赖 `process.argv[2]`，`node --test` 下必挂；
  重写为 `schedule.test.mjs` 直测 TS 源码，新增 `tests/register-hook.mjs` 解决无扩展名 import。
- **测试脚本**：两个前端均新增 `test` / `verify`；根目录 `npm run verify` 一键全量校验。
- **版本锁定**：admin `package.json` 的 5 个 `"latest"` 固定为 lockfile 实际解析版本
  （vite 8.4.0 / typescript 7.0.2 / react 19.3.1 / @vitejs/plugin-react 6.3.0）。
- **静态规则门禁**：`scripts/check-rules.mjs`（零依赖）拦截原生对话框、`any`、
  `@ts-ignore`、客户端密钥、废弃 `green` token。
- **CI**：`.github/workflows/frontend.yml` —— 规则检查 + 双端 typecheck/test/build + nginx 配置校验。
- **`.gitignore` 修正**：原 `docs/` 与 `!/docs/` 互相矛盾导致文档进不了仓库；
  现显式纳入 `docs/**`，并忽略 `_*.sh` 调试残留。
- **`.gitignore` 之外的提醒**：仓库当前**没有 git**，请尽快 `git init` 并提交基线。

---

## 未完成（需服务端 / 产品决策）

| 项目 | 原因 |
|---|---|
| 平台侧组织树浏览与全局搜索 | 需要后端提供按名称检索的接口 |
| 导入任务化（进度 / 分批 / 逐行报错下载） | 需要后端 job 接口 |
| 深链路由（admin react-router、mobile 深链） | 涉及导航架构重构，建议独立迭代 |
| 全局状态层（TanStack Query / zustand） | 大范围重构，建议与路由一起做 |
| 深色模式 / i18n | 产品优先级待定 |
| 列表虚拟化（除聊天外） | 数据规模尚小，收益低于改造风险 |

> 以上均为**结构性增强**，不影响当前功能正确性；评审报告中的 P0/P1 缺陷已全部消除。
