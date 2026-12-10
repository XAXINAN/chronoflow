# 时纪流 ChronoFlow 前端全量评审报告

**评审基准：** 按微信（WeChat）级别的企业级消费级前端标准评判
**评审范围：** `app/frontend/mobile`（RN/Expo App）+ `app/frontend/admin`（Web 管理后台）
**评审方式：** 全量源码通读 + 类型检查 + 测试执行 + 量化扫描，所有结论均附 file:line 证据
**代码规模：** mobile 5,637 行 / 50 文件；admin 2,002 行 / 39 文件
**日期：** 2026-12-09

---

> ### ✅ 修复状态（2026-12-09）
>
> 本报告中的 **全部 P0（11 项）与 P1 已修复并验证**，另有大量 P2 项一并处理。
> 验证结果：
> - `node scripts/check-rules.mjs` —— 92 个文件通过
> - mobile：`tsc --noEmit` 通过，**7/7** 测试通过
> - admin：`tsc --noEmit` 通过，**2/2** 测试通过，`vite build` 成功
> - CI 已建立：`.github/workflows/frontend.yml`
>
> 修复说明见 [frontend-fixes.md](./frontend-fixes.md)。以下为**原始评审记录**，保留以便追溯。

---

## 一、总体结论

> **一句话：这是一个"业务逻辑过硬、工程底座缺位"的项目。**
>
> 产品判断力和领域建模达到了中高级团队水准（合规设计、并发守卫、重复日程引擎、更新包校验都是真的做得很好），
> 但**平台层（platform layer）几乎不存在** —— 没有路由、没有请求层、没有状态管理、没有设计系统、
> 没有组件库、没有 ErrorBoundary、没有 lint/CI。所有能力都在每个页面里被重新手写一遍，然后各自跑偏。

### 评分卡

| 维度 | 得分 | 说明 |
|---|---|---|
| 产品与合规设计 | **A-** | 隐私同意、敏感信息二次授权、注销/撤回、青少年模式、备案号 —— 比多数团队更严谨 |
| 类型安全 | **A-** | `strict: true`，**0 处 `any`**，0 处 `@ts-ignore`，`tsc --noEmit` 全绿 |
| 核心算法质量 | **A** | 重复日程 + 提醒调度 + SSE 流式解析 + 更新包 SHA256 校验，均可圈可点 |
| 并发正确性（聊天） | **A-** | `ChatSession` 的 generation/selection/list 三重守卫是专业级实现 |
| 架构分层 | **D** | 670 行「上帝组件」承载 9 个页面 + 10 个弹窗；admin 三个 Workspace 各自为政 |
| 网络层 | **F** | 15 行 `api()`：无超时、无重试、无取消、无 401 恢复、无刷新 |
| 状态管理 | **F** | 无 store、无 query 缓存；靠 60+ 个 prop 手工穿透 |
| 设计系统 | **D** | 有心做 token（theme.ts），但 266 处硬编码色值、97 个不同灰度绕过 token |
| 交互质量（微信对标） | **D** | 0 `FlatList`、0 骨架屏、0 下拉刷新、0 乐观更新、0 图片缓存 |
| 可访问性 | **D-** | 106 个 Pressable 仅 33 个有 label；对比度最低 2.85:1 |
| 性能 | **D** | 每按键全量 filter+sort；每 token 重渲染全部消息并重解析 Markdown |
| 工程化 / CI | **F** | 0 lint、0 CI、0 test script、1 个测试是坏的、admin 用 5 个 `latest` 版本 |
| 安全 | **C+** | SecureStore、更新包双重校验（好）；但 SSRF 式 Chat WebView 链接、明文 token 残留 |

**综合评级：C（业务与算法 A，平台与工程化 D/F）。**
> 作为"能跑起来的产品"：合格。作为"企业级前端资产"：不及格。
> 距离"微信级企业应用"还需要约 **8–12 周**（1–2 名资深前端 + 1 名后端配合）补齐平台层；其中 P0 的 11 项必须在任何对外发布前完成。

---

## 二、先说做得好的（不要在重构中弄坏）

这些是真实达到或超过行业水准的部分，必须保护：

1. **重复日程引擎** (`mobile/src/features/calendar/schedule.ts:12-56`)
   从首次出现正向计算（避免短月漂移）、月末 clamp（31→28→31 正确）、
   **对数级二分查找**定位下一次出现（支持 2100 年远期日程）、跳过日期 O(1) 处理。
   我用两个时区独立复跑验证：**月末漂移、DST、跳过传染、`never` 结束条件均不成立 —— 无 bug。**

2. **提醒调度** (`features/calendar/syncReminders.ts:28-31`)
   Promise 串行队列防重入、差量 reconcile（只增删变化项）、**失败回滚**（catch 里取消已添加项）。
   标识符用 `id + timestamp + contentHash` 做指纹，内容变更可自动重排。

3. **SSE 流式解析** (`features/chat/chatStreamService.ts:22-46`)
   正确使用 `getReader()`、`TextDecoder({stream:!done})`、跨 chunk 边界缓冲、`reader.cancel()` 清理。
   这在 RN 生态里属于少数派正确实现。

4. **聊天并发守卫** (`features/chat/chatSession.ts:5-22`)
   `generation / selection / list` 三重计数 + `AbortController`，正确解决了"切换账号/切换会话时旧响应回写"这个经典难题。

5. **更新包安全校验** (`features/updates/softwareUpdate.ts:14-16`)
   下载 URL 强制 `https://chronocloud.top/downloads/*.apk` + **SHA-256 格式校验** + 体积上限 500MB。属于供应链安全良好实践。

6. **Token 存储** (`shared/services/sessionStorage.ts:8-29`)
   移动端走 `expo-secure-store`（Keychain/Keystore），并有 legacy AsyncStorage 迁移逻辑。

7. **合规完整度** —— 隐私政策/用户协议/儿童隐私规则三件套、地图与实名**单独二次授权**、
   拒绝后仍可用核心功能、注销 + 撤回同意、青少年年龄确认、APP 备案号展示。
   这部分是很多商业 App 都没做到的。

8. **类型纪律** —— 0 `any`、0 `@ts-ignore`、0 静默 `catch {}`。说明团队是认真的。

---

## 三、P0 阻断级问题（不可上线）

### P0-1｜聊天正文中的链接可直接点击外跳（安全）
`mobile/src/features/chat/ChatScreen.tsx:27`
```ts
link: { color: ink },
```
`MarkdownStream` 使用库默认 `onLinkPress` → 直接 `Linking.openURL`。
聊天内容是模型基于用户日历自由文本生成的非可信内容。用户（或被注入的日历标题）构造
`[点我](https://evil.com/xxx.apk)` 即可**无确认跳转下载/钓鱼**。在 IM 产品里这是最高等级的安全漏洞。
> **修复：** 覆写 `onLinkPress`，弹 `AppDialog` 显示完整 URL，仅放行 http/https，用户明确确认后才跳转。

### P0-2｜待办行存在嵌套 Pressable（核心页面交互失效）
`mobile/src/features/todos/TodoScreen.tsx:23`、`:24`
```tsx
<Pressable onPress={openTodoEditor}>      // 整行
  <Pressable onPress={toggleTodo} …>      // 复选框
  <Pressable onPress={deleteTodo} …>      // 删除（弹破坏性确认）
</Pressable>
```
RN 对嵌套 Pressable 的事件冒泡/命中测试行为不可靠，删除按钮是最可能丢事件的。
**这是全 App 使用频率最高的界面。** 微信级产品绝不允许核心操作打架。
> **修复：** 外层改 `View`，内部三个控件平级；或显式划分 hit area。

### P0-3｜全局无 401 恢复机制（会话过期后应用变成"活的死局"）
`mobile/src/shared/services/api.ts:7-19` + `features/profile/account.ts:3-6`
`api()` 只抛通用 `ApiError`；全 App 仅在启动引导处处理 401
（`AppContent.tsx:169`、`:250`、`:329`）。会话一旦中途过期：
每个切换前后台都会弹一次「数据刷新失败」弹窗（`useUserData.ts:39`），且**永远无法恢复**——
因为 `logout()` 依赖 `revokeSession` 成功才clear local state，而 401 时 `revokeSession` 会抛错。
> **修复：** `api()` 内集中处理 401/403 → 清本地会话 + 回登录页；`revokeSession` 改 best-effort。

### P0-4｜离线状态下无法退出登录（隐私风险）
`features/profile/account.ts:3-6` + `AppContent.tsx:215-223`
`logout()` 先 `await revokeSession(token)`，失败则 `Alert('退出失败')` 并且**保持登录**。
用户想把手機交给别人时，无网络就无法退出。这是隐私合规问题（个人信息保护法：撤回同意权）。
> **修复：** 无条件 `clearLocalSession()` 先行，`revokeSession` 静默 best-effort。

### P0-5｜管理后台：管理员列表静默丢弃非超管账号
`admin/src/features/administrators/useAdmins.ts:17`
```ts
setItems((await api.get<PlatformAdmin[]>('/platform/admins'))
  .filter(item => item.role === 'super_admin'));
```
创建管理员时（`useAdmins.ts:28`）**不传 role**，新建账号若无 `super_admin` 角色就永远不显示。
运营**无法审计平台上到底有哪些管理员** —— 这在企业级后台是致命缺陷。
> **修复：** 去掉客户端 filter，改服务端筛选，列表增加角色列。

### P0-6｜管理后台：管理员停用不留原因，与账号/租户规则不一致
`useAdmins.ts:37` 直接 `{ disabled: !item.disabled }`；
而 `usePlatformAccounts.ts:56-61`、`usePlatformTenants.ts:52-56` 都强制要求填写原因并写入审计。
**停用超管 = 最高危操作之一，却在审计日志里留下 `reason = null`。**
> **修复：** 复用同一 `requireReason` 弹窗原语；所有状态变更统一入审计。

### P0-7｜管理后台：部门行操作守卫重叠且自相矛盾
`admin/src/app/DepartmentWorkspace.tsx:232-236`
同一行可能同时显示「重置密码」「撤销账号」，而「设为管理员」被隐藏；
且非主管理员能看到「撤销账号」——与该页自己的脚注 `:246`「仅主管理员」直接矛盾。
运营会误以为自己有权限，执行后被服务端拒绝或产生越权后果。
> **修复：** 抽 `allowedActions(account, ctx)` 纯函数，UI 只渲染该函数返回值，并补组合测试。

### P0-8｜管理后台：平台角色没有「组织浏览」能力
`admin/src/app/PlatformWorkspace.tsx:22-27`
平台侧只有「创建组织」「租户管理」「账号」「管理员」「审计」。
真实客户支持的第一诉求（"我们的部门树怎么乱了 / 帮我恢复某个部门"）**只能靠手填裸 ID**
（`DepartmentWorkspace.tsx:190-193`）。企业级后台不可能缺少组织树浏览 + 按名称搜索。
> **修复：** 增加组织树 + 部门下钻 + 全局搜索。

### P0-9｜管理后台：数据导入是"全有或全无"的一次性 POST
`admin/src/features/persons/useImportPanel.ts:16`、`ImportPanel.tsx:14-15`
无文件上传、无字段映射、无进度、无超时、无服务端任务 ID。
5,000 行数据靠一个 `fetch` 长期挂起；失败后用户不知道第几行出错。
> **修复：** 文件上传 → 服务端 job id → 轮询/SSE 进度 → 可下载的逐行错误报告 → 分批提交。

### P0-10｜管理后台：无客户端能力模型，未知 workspace 落到租户后台
`admin/src/app/App.tsx:31-35`
```tsx
if (me.workspace === 'department') return <DepartmentWorkspace …/>;
if (me.workspace === 'platform')  return <PlatformWorkspace …/>;
return <TenantWorkspace …/>;        // ← 任何未知值都当租户管理员
```
无 `capabilities: string[]`、无 `<Can perm="...">` 守卫。菜单级、动作级权限各页面自行 if 判断，必然发散。
> **修复：** 服务端下发能力列表；`<Can>` 组件；**默认拒绝**；未知 workspace 渲染「无权访问」。

### P0-11｜管理后台：破坏性操作依赖 `window.confirm` / `window.prompt`
全 admin 共 **22 处** `window.confirm/alert/prompt`。
`DepartmentWorkspace.tsx:130` 与 `:142` 对**同一操作**连续弹两次确认；
`useRequests.ts:27` 用 `window.prompt` 让运营填写**可选**的拒绝原因 —— 身份绑定审核就此被"可选"掉了。
> **修复：** 自建 Modal 原语（focus trap / ESC / aria-modal / 危险样式 / 输入名称二次确认）；审批原因强制必填。

---

## 四、P1 重要问题

### 4.1 架构与分层

| # | 问题 | 证据 |
|---|---|---|
| 1 | **670 行上帝组件**：`AppContent` 一个 JSX 树承载 9 个页面、10 个 Modal、底部导航、待办输入器 | `mobile/src/app/AppContent.tsx:346-593` |
| 2 | **单行 2,001 字符**；AppContent 内 29 行超 400 字符 | `AppContent.tsx:633` |
| 3 | **路由是手写字符串状态机**，无 react-router（admin）/ 导航库（mobile），无深链、无 Back、F5 重置 | `admin/src/app/PlatformWorkspace.tsx:14`；`mobile/src/app/navigation.ts` |
| 4 | **admin 三个 Workspace 重复实现**表格/弹窗/分页/确认 | `PlatformWorkspace` / `TenantWorkspace` / `DepartmentWorkspace` |
| 5 | **无组件库**：admin 仅 lucide-react，每张表都是手写 `<table>` | `admin/package.json:12-19` |
| 6 | **hook 返回 40+ 键对象**，暴露全部 setter，无法封装、无法单测 | `useEventController.ts:134`（约 2,700 字符一行） |
| 7 | **0 个 ErrorBoundary** —— 任一渲染异常白屏 | 全仓库无 `componentDidCatch` |

### 4.2 网络与数据层

| # | 问题 | 证据 |
|---|---|---|
| 8 | **`api()` 仅 15 行**：无超时、无重试、无退避、无 AbortSignal、无请求去重 | `mobile/src/shared/services/api.ts:7-19` |
| 9 | **无默认超时**：RN `fetch` 无超时，TCP 卡死则 spinner 永久转 | 同上；仅 `sendChat` 用了 AbortController |
| 10 | **422 结构化校验错误被丢弃**：`detail[]` 直接压成「请求参数有误」 | `api.ts:15`；admin `api.ts:28` |
| 11 | **admin 401 仅在启动时处理**，中途过期后各面板静默空白、按钮全失效 | `admin/src/app/useAdminSession.ts:32` |
| 12 | **admin 7 个 hook 缺竞态守卫**：慢响应可覆盖新页面数据 | `useAudit.ts:13-25`、`usePersons.ts:19-38` 等 |
| 13 | **两条鉴权路径并存**（全局 provider + 逐调用传 token），换账号后可能用旧 token | `admin/src/shared/services/api.ts:10-14` |
| 14 | **错误态与空态混淆**：请求失败时同时显示「没有匹配的账号」 | `admin/src/features/accounts/Accounts.tsx:28` |
| 15 | **无任何缓存/失效策略**：每次操作后全量 reload | 各 `use*.ts` |

### 4.3 交互质量（微信对标差距最大的地方）

| # | 问题 | 证据 | 微信的做法 |
|---|---|---|---|
| 16 | **0 处 `FlatList`，36 处 `ScrollView`** | 全 mobile | 长列表全用虚拟化 |
| 17 | **会话列表每条消息全量重渲染 + 每次 token 重解析全部 Markdown** | `ChatScreen.tsx:47-49` | FlatList + memo + 仅流式气泡更新 |
| 18 | **0 骨架屏**：加载中直接显示「还没安排」等空态文案 | `CalendarScreen.tsx:39`、`TodoScreen.tsx:23` | 骨架屏 / 区分 加载·空·失败 |
| 19 | **0 下拉刷新**：仅靠前后台切换刷新 | `CalendarScreen.tsx:26` | 全局下拉刷新 |
| 20 | **0 乐观更新**：勾选待办要 2 次往返才变色 | `useTodoController.ts:77-82` | 立即反馈 + 失败回滚 |
| 21 | **搜索无防抖**：每键对全量数据 `.filter().sort()` | `AppContent.tsx:267-268`、`:347` | ~200ms 防抖 + 取消 |
| 22 | **日历网格每次渲染 O(42 × N)**：`getOccurrences` 在 42 个格子内循环调用 | `CalendarScreen.tsx:37` | 预计算 map |
| 23 | **地点搜索每次按键都消耗高德配额** | `PlaceSearch.tsx:27` | 长度阈值 + 取消 |
| 24 | **49 处原生 `Alert`**，无 toast、无 snackbar、无统一提示层 | 全 mobile | 统一 toast |
| 25 | **`AppDialog` 不排队**：并发弹窗后者覆盖前者 | `AppDialog.tsx:12-14` | 消息队列 |
| 26 | **无图片缓存/占位/渐显** | `UserAvatar.tsx` | 统一图片组件 |
| 27 | **无离线能力**：断网即整页失败 | 全仓库 | 本地缓存 + 乐观写入 |

### 4.4 设计系统

| # | 问题 | 证据 |
|---|---|---|
| 28 | **266 处硬编码色值 / 97 个不同值**，而 `theme.ts` 只定义 5 个 | `theme.ts:1-5` |
| 29 | **token 名与值矛盾**：`export const green = '#222222'` —— 所有"成功"提示渲染成近黑色 | `theme.ts:2` |
| 30 | **`appStyles.ts` 1,803 行 / 369 个扁平样式键**，无分组、无层级 | `shared/styles/appStyles.ts` |
| 31 | **同一"状态栏 padding"表达式重复 3 次** | `appStyles.ts:9,14,21` |
| 32 | **无深色模式**（`app.json` 写死 `userInterfaceStyle: light`） | `app.json:10` |
| 33 | **字号全部固定 px**，仅 2 处考虑字体缩放 | 全 mobile |

### 4.5 可访问性

| # | 问题 | 证据 |
|---|---|---|
| 34 | **106 个 `Pressable` 仅 33 个有 `accessibilityLabel`** | 量化扫描 |
| 35 | 日历月份箭头、日期格子无 label —— 读屏只念「5」而非「5日 周日 有日程」 | `CalendarScreen.tsx:35-37` |
| 36 | 聊天发送按钮（纯图标）无 `accessibilityLabel` | `ChatScreen.tsx:52` |
| 37 | **对比度不达标**：`#999999` on `#ffffff` ≈ 2.85:1（AA 要求 4.5:1） | 多处 |
| 38 | admin 8 个弹窗仅 2 个有 `role="dialog"`，**无一可 Esc 关闭 / 无 focus trap** | `admin/src/.../Admins.tsx:20` 等 |
| 39 | 进度条无 `accessibilityRole="progressbar"` | `SoftwareUpdate.tsx:51` |

### 4.6 安全

| # | 问题 | 证据 |
|---|---|---|
| 40 | **P0-1 聊天链接外跳** | 见上 |
| 41 | **`/console` 零安全响应头**：无 CSP、无 X-Frame-Options、无 Referrer-Policy | `infra/hangzhou/nginx.conf:31-34` |
| 42 | **token 删除顺序不安全**：先删 SecureStore 后删 AsyncStorage，中途被杀则明文残留 | `sessionStorage.ts:26-29` |
| 43 | **实名信息采集后不清理**：相机权限在收集 PII 之后才申请，拒绝后身份证号仍留在 state | `useProfileController.ts:119-123` |
| 44 | admin 实名只显示布尔值，无脱敏展示、无审计级解盲 | `admin/src/features/accounts/Accounts.tsx:38` |
| 44a | **高德「安全密钥」被打进客户端**：`EXPO_PUBLIC_AMAP_SECURITY_CODE` 是服务端密钥，但 `EXPO_PUBLIC_*` 会被 Expo **内联进 JS bundle**，任何人解包即可获取并绕过配额/防盗用 | `MapPicker.tsx:54`、`PlaceSearch.tsx:14`、`mobile/.env` |
| 44b | **`docs/` 被 `.gitignore` 忽略**（第 28 行 `docs/` 与第 29 行 `!/docs/` 互相矛盾），文档（含本报告、API 契约、验收标准）无法进入版本控制 | `.gitignore:28-29` |
| 44c | **仓库没有任何版本控制**（`not a git repository`）—— 无历史、无法回滚、无法 code review、无法追溯谁改了什么 | 已验证 |

### 4.7 代码正确性（可复现缺陷）

| # | 问题 | 证据 |
|---|---|---|
| 45 | **更新状态 1 秒轮询永不停止**：即使不下载也 1Hz 打 native bridge | `useAppUpdateController.ts:28` |
| 46 | **提醒权限撤销后旧通知永不清理**：权限检查在取消逻辑之前 return | `syncReminders.ts:10-13` |
| 47 | **SSE 单帧 JSON 解析失败会中断整条流**，丢弃后续所有内容 | `chatStream.ts:98` + `chatStreamService.ts:146` |
| 48 | **`\r`/`\n` 跨 chunk 边界未归一化** | `chatStreamService.ts:135-141` |
| 49 | **聊天 `chatSending` 可能永久卡住** | `useChatController.ts:162-165` |
| 50 | **组织显示开关竞态**：快速连点丢失 update | `useOrganizationCalendar.ts:62-67` |
| 51 | **`DepartmentAccounts` 单一 busy 禁用全部行** | `DepartmentAccounts.tsx:18` |
| 52 | **`KeyboardAwareScrollView` 在 Android 上叠加 padding**，产生约一屏空白 | `KeyboardAwareScrollView.tsx:34` |
| 53 | **部门移动功能死路**：可选上级只列 `highRisk`，非高危部门永远无法当选 | `admin/src/features/departments/DepartmentTreeActions.tsx:8` |
| 54 | **侧边栏「绑定审核」角标不刷新**，且切换筛选后停在不正确数字 | `admin/src/features/requests/useRequests.ts:17` |

### 4.8 工程化（这一项最需要正视）

| # | 问题 | 证据 |
|---|---|---|
| 55 | **0 lint**（mobile、admin 均无 ESLint/Prettier 配置） | — |
| 56 | **0 CI**：无 `.github/workflows` | 仓库根目录 |
| 57 | **mobile `package.json` 无 `test` 脚本** | `mobile/package.json:6-12` |
| 58 | **1 个测试是坏的**：`schedule.test.cjs` 依赖 `process.argv[2]`，`node --test` 跑必挂 | `tests/schedule.test.cjs:2` |
| 59 | **admin 5 个依赖写 `"latest"`**，lockfile 已解析到 TypeScript 7.0.2 / Vite 8.4.0 | `admin/package.json:13-17` |
| 60 | **测试仅覆盖纯函数**：所有控制器、api、sessionStorage 零测试 | `mobile/tests/`、`admin/tests/` |
| 61 | **无 Git 仓库**（`not a git repository`）—— 无版本历史、无法回滚 | 已验证 |
| 62 | **`latest`/`any` 之外**：`APP_VERSION` 在 3 处重复维护 | `AppContent.tsx:47-48` vs `app.json:5,38` |

---

## 五、P2 改进项

- `DefaultAvatar` 重复定义（`UserAvatar.tsx:7` / `ProfilePages.tsx:11`），且 `AppContent.tsx:31` 导入未使用
- 死状态 `emailCodeSent`（`useProfileController.ts:15`，写入后从未读取）
- 死代码 `PageTransition` 的 `previous` 双图层动画**从未被调用**（全部调用点不传 `previous`），
  注释里写着"与微信一致的左右推拉转场"，实际只跑了单层——**代码在说谎**
  （`shared/components/PageTransition.tsx:31` vs `AppContent.tsx:354,395,397,399`）
- 魔法数字：`42`（日历格）、`90`（上下文阈值）、`60`（提醒上限重复 2 次）
- 无 i18n：100% 硬编码 zh-CN，`toLocaleString('zh-CN')` 散落各处
- 无全局搜索 / 命令面板 / 面包屑（admin 的 crumb 是死的两层文本）
- admin 表格无排序、部分列表无分页（`Tenants.tsx:36`、`Requests.tsx:27`）
- 审计动作/结果直接渲染协议枚举（`DepartmentAudit.tsx:46`），中文映射表已存在却未使用
- 无 `prefers-reduced-motion` / 深色模式 / `tabular-nums`（admin）
- admin 打包为单一 319KB chunk，无 manualChunks、无 sourcemap
- `README` 描述的目录结构（`src/views`、`src/hooks`）实际不存在
- 营销站点与 console 共用 vite `public/`，构建 console 会覆盖官网
- **移动端根目录被 34 个临时调试脚本污染**（`_build.sh`、`_shot.sh`、`_metro2.sh`…），并存在一个 0 字节的杂散文件 `400`；这些无版本控制痕迹的脚本说明调试过程未纳入工程化

---

## 六、修复路线图

### 第 1 周 —— 止血（P0 安全 + 正确性）
1. 聊天链接加确认（P0-1）
2. 待办嵌套 Pressable 重构（P0-2）
3. `api()` 加超时 + 集中 401 处理 + logout 本地优先（P0-3、P0-4）
4. admin 管理员列表去掉 `filter`、状态变更补原因（P0-5、P0-6）
5. `allowedActions()` 纯函数 + 单测（P0-7）
6. 修 `schedule.test.cjs`，加 `test` 脚本，可跑全绿

### 第 2–5 周 —— 建底座（一次性投入，之后每个新页面都快 5 倍）
7. **mobile**：引入 `@tanstack/react-query` + 集中 `api` 层（超时/重试/取消/401/刷新）
8. **mobile**：拆 `AppContent` → 每页一个 screen 目录；状态收进 store（zustand）
9. **mobile**：建立设计系统（间距/字号/语义色 token 分层，消除 266 处硬编码；`green` 改名 `inkStrong` 或修值）
10. **admin**：react-router v7 + TanStack Query + Ant Design Pro（或 Arco）
    统一 `DataTable`（分页/排序/筛选/骨架/空态/错误重试）+ `Modal`（focus trap/ESC）+ 全局 401 + CSP

### 第 6–8 周 —— 微信级体验
11. 长列表全部 `FlatList`/`FlashList` + `React.memo`；聊天流式只更新末条
12. 骨架屏 / 空态 / 错误态三态分离；全局 toast；下拉刷新；乐观更新 + 回滚
13. 搜索防抖 + 取消；日历网格预计算
14. 可访问性专项：`Pressable` 全部补 label，对比度达标，admin 弹窗 a11y
15. ErrorBoundary + 埋点/崩溃上报

### 第 9–12 周 —— 企业化
16. 能力模型（`capabilities` + `<Can>`），默认拒绝
17. 组织树浏览 + 全局搜索 + 文件导入流水线（进度/逐行报错）
18. CI：lint + typecheck + test + build，容器化，`npm ci` 严格锁版本
19. 建立 Git 仓库与分支/发布流程（当前无版本控制，这是最高优先级的基础设施风险）

---

## 七、给管理层的三句话总结

1. **业务与合规判断力是这项目的资产**，重复日程、提醒调度、流式聊天、更新包校验、隐私授权流都做得比同行扎实——不要在重构中推倒它们。
2. **问题是"平台层缺失"而非"某人写错了"**：没有路由、请求层、状态层、组件库、测试与 CI，导致每页手写、各自发散，缺陷由此系统性产生。
3. **上线前必须处理 P0 的 4 个移动端问题（链接外跳、嵌套点击、会话无法恢复、离线无法退出）和 7 个后台问题**；随后投入约 8–12 周补齐底座，才能称得上"企业级"。
