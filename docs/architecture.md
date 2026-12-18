# 系统架构

**适用范围：** 当前工作区代码。**维护要求：** 路由、权限或数据归属变化时同步更新本文和接口文档。

## 服务与流量

```mermaid
flowchart LR
  M[移动端] --> N[Nginx]
  W[管理后台] --> N
  N -->|/api/ai/*| P[Python AI]
  N -->|其他 /api/*| J[Java 业务 API]
  J --> DB[(PostgreSQL)]
  P -->|受限角色| DB
  P --> L[模型与 MCP]
```

杭州配置中，Java 和 Python 端口绑定服务器回环地址；Nginx 负责公网 TLS 和转发。`18443` 是旧版客户端兼容入口，迁移前应保留并验证。静态站点与 `/console/` 的路径以 `infra/hangzhou/nginx.conf` 和服务器实际配置为准。

## 服务职责

Java 拥有个人账号、JWT、日程、待办、头像、实名认证、平台、租户及组织部门业务。Java 根包为 `com.chronocloud.chronoflow`，按 `auth`、`event`、`todo`、`platform`、`tenant`、`department` 等领域划分，再按 `controller`、`service`、`repository`、`mapper` 和 `model` 分层。数据访问使用 MyBatis-Plus；常规查询使用 BaseMapper，复杂 PostgreSQL 查询和锁通过 Mapper SQL 执行；需要组合查询或整理结果时使用 Repository，简单访问由 Service 直接调用 Mapper。`common`、`config`、`web` 保存共用基础设施。请求和响应类型分别使用 `Request`、`Response` 后缀。

Python 验证 Java 用户令牌，只处理 AI 对话、消息、上下文压缩、模型调用、工具和审计。`app/routers` 负责 HTTP，`app/services` 编排业务，`app/repositories` 访问数据，`app/models.py` 与 `app/schemas.py` 定义持久化及接口模型，`app/agent` 保存智能体运行代码；`agent/contracts.py` 定义运行器、流处理和审计共用的请求与事件模型，避免审计服务仅为事件类型依赖具体运行器。AI 默认关闭，关闭时 `/ai/*` 不注册。

移动端和管理后台的 `app` 负责应用装配，`features` 按功能聚合界面和逻辑，`shared` 保存公共组件、模型及服务。Android / iOS 应用标识均为 `com.chronocloud.chronoflow`。

## 前端分层约定

两个前端共用同一套分层约定，新增代码应遵守：

| 目录 | 职责 | 约束 |
| --- | --- | --- |
| `src/app` | 应用装配、导航状态 | 不写业务逻辑 |
| `src/features/<domain>` | 一个领域的界面 + 控制器 | 控制器（`use*Controller` / `use*`）承担全部状态，组件只渲染 |
| `src/shared/components` | 跨领域复用组件 | 不依赖 `features` |
| `src/shared/domain` | 纯函数业务规则 | **必须可单测**，不依赖 React |
| `src/shared/services` | 网络、存储 | 唯一 HTTP 出口 |
| `src/shared/styles` | 设计 token 与样式 | 颜色必须走 token |

### 网络层

两个前端的 `api` 模块是唯一请求出口，统一具备：默认超时（移动端 15s、后台 20s，上传 120s）、`AbortSignal` 合并、网络错误与业务错误分类（`isNetworkError` / `isTimeout` / `isUnauthorized`）、**401/403 全局处理**（清理会话回到登录页，同一凭证只触发一次）、以及保留 FastAPI 的 422 字段级错误（`fieldErrors`）。

不要在 `features` 里直接 `fetch`。

### 权限与危险操作（管理后台）

- 行内可用操作**必须**由纯函数推导，不要在各按钮上重复写条件。部门账号的权限矩阵在 `admin/src/shared/domain/departmentPermissions.ts` 的 `allowedActions()`，并有全组合测试。
- 未知或缺失的 `workspace` **默认拒绝**，渲染「无权访问」，不得回落到任何工作台（`admin/src/app/App.tsx` 的 `switch`）。
- 破坏性操作统一使用 `admin/src/shared/components/confirm.tsx` 的 `useConfirmDialog()`，禁止 `window.confirm/prompt/alert`（由 `scripts/check-rules.mjs` 强制）。高危操作应要求填写原因，必要时要求手输名称二次确认。

### 页面转场（移动端）

全 App 只有**一套**转场：`mobile/src/shared/components/PageTransition.tsx`。它自行快照上一帧，因此返回时底层页面能归位；`forward` 为两层同时左移/滑入，`back` 为反向。`AppContent` 用单一 `routeKey` 推导页面身份并包裹所有标签与子页面，整屏级 Modal（实名认证、法律文本）也走同一转场。**不要在页面内另写动画。**

## 页面顺序

移动端用 `mobile/src/app/navigation.ts` 统一约束进入与退出顺序，页面不自行跳转：一层为底部标签（日历首页、待办、组织、纪灵、我的），二层为标签子页面，三层以上为同一流程内的页面。子页面只能从本标签主页进入，且只能前进到其直属下一级；越级或跨标签进入子页面会被忽略。返回顺序固定为弹层 → 子页面 / 流程页逐级回退 → 标签主页 → 日历首页；切到其他标签时进入该标签主页，返回可回到切换前的页面。页面标题由层级映射给出，各页面不再自行拼写标题。新增或调整子页面时，需同时更新该文件的层级映射、`mobile/tests/navigation.test.mjs` 与 `mobile/tests/transition.test.mjs`（后者锁定每个层级的方向语义）。

管理后台的左侧导航在切换工作台分区时只挂载当前分区的面板，分区内弹窗随分区切换关闭，弹窗关闭后回到原分区。新增分区时保持这一顺序，不跨分区保留弹窗状态。

## 数据与权限

PostgreSQL 保存业务和 AI 数据；`database/schema.sql` 定义首版结构，Java 启动不自动建表。新建空库由数据库所有者初始化，Python AI 运行时使用 `chronoflow_ai` 受限角色，由 `database/scripts/provision-ai-role.sql` 配置。授权脚本授予账户 ID/停用状态、令牌撤销记录的必要读取权限及 AI 表读写权限，并检查 public 对象是否已有多余授权；它不应读取用户日程、待办、资料和租户数据。部署时仍需审计其他 schema、函数及后续权限变更。`/ready` 只检查数据库连接及部分必需表，不能证明整个数据库结构与首版完全一致。

组织部门的新模型以 `tenants` 表示组织、`organizations` 表示部门；对外部门 ID 仅在组织内唯一，内部主键用于关联。`department_model` 将新模型与旧租户申请和管理员流程隔离；旧人员关系不会自动变为已申领的部门身份。部门账号按工号在组织内共用人员记录，申领及高危操作在事务中检查身份和授权范围。组织内容和按用户记录的待办完成状态独立于个人日程与待办。现有数据库需要先评估并执行 `database/migrations/20261209_department_accounts.sql`，不能重复执行到已按新 `schema.sql` 初始化的数据库。

Java 和 Python 必须使用同一 JWT 密钥。用户登出后该令牌被撤销；AI 验证账户状态和撤销记录。AI 的既有会话使用独立 PostgreSQL 会话级锁约束并发生成；竞争请求返回 409，锁连接丢失时不能持久化旧回复。连接数规划需计入并发流。

## 外部依赖

短信、邮件、对象存储、实人认证、高德地图和模型服务均依赖对应配置及服务商；缺省环境不代表外部链路已验证。头像和日程/待办附件均为私有存储，读取使用短期签名地址。日程提醒由设备本地通知承担，最多安排最近 60 条，长时间不打开应用可能耗尽已排程提醒。

**客户端密钥边界：** `EXPO_PUBLIC_*` 与 `VITE_*` 变量会被内联进前端产物，**任何服务端密钥都不得放入**。高德安全密钥（`securityJsCode`）必须留在服务端代理，客户端只配置代理地址（`EXPO_PUBLIC_AMAP_SERVICE_HOST`）。该约束由 `scripts/check-rules.mjs` 的 `no-client-secret` 规则强制。

### AI 会话列表查询

会话列表按用户 ID 约束，返回已有消息的会话，包括生成失败后仅保存了用户消息的会话；空会话不显示。消息数由数据库查询聚合取得，不逐个加载完整历史。会话历史与生成请求仍按会话所有权校验。

### 部门账号写入授权

创建部门或部门账号时，服务在密码哈希前检查调用者的部门范围；取得组织锁后再次检查权限，再执行写入。创建管理员账号要求主管理员权限。这样既避免无权限请求触发密码哈希，也防止权限在操作期间变化后继续写入。

### 验证码生成

六位数字验证码由 `common/security/VerificationCodes.java` 统一生成：单一线程安全的 `SecureRandom`，固定补零为 6 位。认证、部门登录、个人密码、主管理员交接与恢复、账号操作及解绑等 7 个服务不再各自实现随机码；开发环境验证码由 `SmsDeliveryService` 或配置决定，该业务分支仍保留在原服务中。

### 站内通知

`OrganizationNotificationService` 承担分页校验与「通知不存在」语义，`OrganizationNotificationController` 只做协议转换，不再直接注入 MyBatis mapper。响应仍复用 mapper 记录类型，与部门审计、内容及反馈控制器保持一致；后三者尚未拆分出独立响应类型，属于已知待办。

### 参数类型错误契约

`ApiErrorHandler` 对 `MethodArgumentTypeMismatchException` 按目标类型返回字段级错误：数字为 `int_parsing`、时间类型为 `datetime_parsing`、布尔为 `bool_parsing`，`loc` 精确到参数名（如 `["query","limit"]`）。客户端据此提示「输入应为有效数字」等可定位信息，不再一律提示日期格式错误。

### 移动端会话边界

退出、令牌失效和撤回年龄确认共用本地会话清理路径。清理后重新挂载应用界面，使日程、资料、聊天及表单草稿不跨会话保留；服务端令牌撤销尽力执行，网络失败时令牌可能继续有效至到期。

### AI 工具审计数据

工具事件在保存和发送给客户端前会遮盖常见凭据字段及部分令牌格式；历史审计读取也会做相同处理，无法解析的历史摘要不再原样返回。这是有限规则，不保证识别所有秘密；工具和模型配置仍应避免返回或记录凭据，既有数据库记录须按数据保留策略单独处置。

### 实名认证界面

移动端认证表单与服务商 WebView 位于 `features/profile/RealNameDialogs.tsx`，状态和请求由资料控制器提供，回跳 URL 校验由同一功能目录中的独立模块负责。应用入口只负责挂载与布局参数。

### 账号与令牌失效

用户令牌签发时写入 `ver` 声明，缺失按 0 处理。`UserTokenVersions.invalidateAll(userId)` 在用户级咨询锁下把下一个版本写入 `revoked_user_tokens`（形如 `uv:<userId>:<version>`），`UserAuthFilter` 拒绝版本低于当前值的令牌。停用账号、更换手机号、设置或修改个人密码都在同一事务内提升版本，因此停用后重新启用、或凭证变更后，既有令牌不会复活。管理员令牌复用同一张表、前缀为 `av:<adminId>:<version>`，由 `AdminTokenVersions` 维护；停用管理员与停用租户（`invalidateAllForTenant`）同样使既有令牌失效。两类版本行不会被过期清理删除。Python 只读取令牌哈希与 `uv:` 版本行，按同一规则校验 `ver`。

凭证变更会撤销全部会话（含当前设备），因此移动端在换手机号或改密成功后会主动清理本地会话并提示重新登录。

### 认证错误契约

认证类错误除 `detail` 外返回稳定的 `code`：`unauthenticated`（401，令牌缺失、无效、过期或版本过旧）、`account_disabled`（账号停用）、`tenant_disabled`（租户停用等）、`session_invalid`（其它可判定为会话失效的情形）、`forbidden`（普通权限不足）。前端据此区分“会话失效”与“权限不足”：普通 403 只展示错误，不清除会话。停用账号优先于版本判断，保持返回 403 的既有行为。

### 验证码发送与短信出库

部门高危操作的验证码通过 `sms_outbox` 出库表两阶段发送：业务事务内写入加密验证码与待发送记录，提交后才调用短信服务；失败按配置退避重试，永久失败时删除验证码与冷却记录，使用户可以立即重试且不会收到不可用验证码。认证验证码使用“预留后发送”状态，供应商失败时释放冷却但保留按 IP 的尝试计数。事务回滚不发送短信，也不留下出库记录。

### 列表分页

`GET /events`、`GET /todos` 保持数组响应，新增可选 `limit`/`offset`（默认与上限 500）以及 `X-Total-Count`、`X-Limit`、`X-Offset`、`X-Has-More` 响应头；移动端按 `X-Has-More` 翻页，并在 20,000 条安全上限处显式提示可能不完整。管理端列表使用 `page`/`size` 与 `{total, items}`：`/platform/tenants`（支持 `q`、`status`）、`/admin/admins`、`/admin/users`、`/tenant/persons`、`/tenant/memberships`、`/tenant/join-requests`。授权范围、计数与分页都在 SQL 内完成，避免应用层过滤与 N+1。

### AI 流式预算与网络边界

流式生成对回复正文、推理内容、工具调用次数与工具参数/结果字节数设有可配置上限；超限时截断并发出 `budget.limit`，工具调用数超限以 `STREAM_BUDGET_EXCEEDED` 终止且不保存助手消息，租约在取消或异常时释放。生产环境拒绝明文 HTTP 的 MCP 地址，除非显式列入 `AGENT_MCP_ALLOW_INSECURE_HOSTS`。同步数据库工作通过线程池执行，不阻塞事件循环。

### 头像与实名认证的异步边界

头像完成流程把对象存储的下载、处理与上传放在数据库事务之外，事务内只做状态迁移与补偿标记；待清理记录带“不早于”时间与租约，对象删除在事务外执行，失败按退避重试。实名认证使用显式状态机与预留租约，云认证调用不在事务内持有用户行锁；条件更新保证重复回调幂等。

### 附件上传与清理

个人日程/待办附件每条最多 5 个、单个不超过 15 MB，类型白名单为 JPEG/PNG/WebP、PDF、Word、Excel、PowerPoint 和纯文本。客户端通过预签名 PUT 直传 staging 对象；`complete` 先 HEAD 校验大小与 Content-Type，再由服务端 `CopyObject` 到最终 key 并写入未绑定附件行，避免预签名授权在有效期内重放覆盖已校验对象。保存日程/待办时在事务内锁定并绑定附件，无法绕开用户归属和数量限制。

`AttachmentCleanup` 清理过期上传意图的 staging 对象、超过 24 小时仍未绑定的附件，以及删除操作入队的对象；对象存储调用在数据库事务外执行，失败按退避重试，`NoSuchKey` 视为成功。删除日程/待办或注销账号前先查询对象键入队，再删除行，防止外键级联抹掉对象键造成泄漏。图片使用 OSS 短期签名地址在 App 内显示。OSS 默认域名会强制注入 `x-oss-force-download: true`，PDF/文本无法直接内联，因此 `GET /attachments/preview/{id}?token=...` 由 Java 代理读取对象并以 `Content-Disposition: inline` 输出；令牌为绑定附件 ID 的 5 分钟 HMAC，路径绕过 Bearer 过滤器但必须携带有效令牌。Office 文件不提供预览，继续使用下载地址交给系统应用。白名单排除 SVG/HTML。

### 系统日历同步

配置插件声明 Android `READ_CALENDAR`/`WRITE_CALENDAR` 与 iOS 日历权限说明。Android 原生 `CalendarSyncModule`（`native/calendar`）用 `CalendarContract` 写入首选可写主日历，事件 id 与系统事件 id 的映射存在 `SharedPreferences`；iOS 通过 `expo-calendar`（EventKit）写入系统默认日历，映射存在 AsyncStorage。转换与对账规则在 `features/calendar/systemCalendarPlan.ts`，设备操作在 `systemCalendar.ts`。个人日程按最近 30 天至未来 365 天回填，重复日程导出整条 RRULE；未完成待办按截止日全天导出，无截止时间的待办从当天起持续显示；组织日程不写入，系统日历也不反向导入。

每次对账都比较当前日程/待办、原生映射与 AsyncStorage 中的内容指纹，只新增或更新缺失/改动的条目，并删除已删除、已完成或移出时间窗的旧条目。对账在开启同步、登录恢复、前台刷新、数据变化以及组件/任务条勾选完成后触发（短防抖并按串行队列执行），因此其他设备的修改和后台勾选也会反映到系统日历。单次最多处理 300 条日程和 300 条待办。关闭同步、退出登录、切换账号或撤回同意时清空由时纪流写入的条目，不影响用户自己的日历内容。

### 系统分享截图

Android 的 `ShareActivity` 注册 `ACTION_SEND` + `image/*`，因此系统截屏后的分享面板会出现「时纪流」。Activity 把分享进来的图片复制到应用缓存，把路径、名称、MIME 和大小写入 `SharedPreferences`，然后打开主界面并立即结束；不把临时 `content://` URI 或外部路径交给 JS。`ChronoflowShareModule` 在主界面启动或回到前台时取走并清空待处理记录，App 让用户选择新建日程或新建待办，再把本地 `file://` 图片作为附件上传。记录超过 24 小时未取走视为过期。iOS 使用 `expo-share-intent` 生成 Share Extension 与 App Group，扩展把图片复制到共享容器后通过 scheme 唤起主应用；JS 侧通过 `ShareIntentProvider`/`useShareIntentContext` 取文件并复用同一套“新建日程/待办 + 附件上传”流程。iOS 扩展需要 EAS/Apple Developer 构建，Windows 本地只能验证配置生成，不能真机验收。

### 桌面组件

Android 使用原生 `RemoteViews` 组件（`native/widget` + `withChronoflowWidget` 配置插件）：App 全量加载后通过原生模块把「未来 7 天出现 + 未完成待办」写入 SharedPreferences 快照并刷新组件。组件默认 4×2 且可缩放，顶部「日程 / 待办」标签切换，未开始的日程按时间升序排前、已过时间的排最后。组件按 `AppWidgetManager` 的尺寸选项与 `onAppWidgetOptionsChanged` 自适应：按可用高度决定最多显示 1–3 行并决定是否显示底栏「还有 N 项」，高度很小时隐藏日期并隐藏底栏，宽度较窄时标签省略数量；文字使用 dp 字号，避免大字体机型裁切。标签页按组件 ID 保存在本地。勾选待办由原生 `AppWidgetProvider` 立即显示打勾、随后从组件移除，并把「待办 ID + 账号 ID」同步写入本地队列（`commit()` 落盘）；App 启动或回到前台时只读取当前账号的队列，补发 `PATCH /todos/{id}`（404 视为已完成），先刷新快照再清掉成功条目，失败项保留并按退避重试。快照切换账号时清理其他账号的待同步项。快照不包含令牌、备注、地址或附件。`RemoteViews` 不允许加载 `android.view.View`，分隔线必须用 `TextView` 等允许的控件，否则整张组件布局会加载失败并显示空白。

iOS 使用 `expo-widgets`（应用最低系统版本为 iOS 17，组件交互按钮在 iOS 17 起由 AppIntent 支持）：App 通过 `updateSnapshot` 写入同一份数据；组件为隔离运行时，不能联网。勾选时只把待办从 props 移除并写入 `pendingSync`，WidgetKit 会持久化该 props；App 启动或回到前台时用 `getTimeline()` 读取当前条目，串行补发 `PATCH`（404 视为已完成），失败项保留在 `pendingSync`，成功后再刷新数据。`pendingSync` 合并与过滤逻辑避免 App 刷新时覆盖组件里刚点的操作或把待办重新显示回桌面。

两端的快照在 `useUserData.clear()`（退出、401、账号切换）时清空。Android 组件每 30 分钟由系统重绘一次，iOS 由系统时间线决定；App 未运行不会主动拉取新数据。

### 数据保留

组织反馈与部门审计按 [产品范围](product.md) 的 24 个月策略保留，由 `RetentionService` 分批删除过期记录；默认关闭（`chronoflow.retention.enabled=false`），批次大小、保留月数与执行间隔均可配置。站内通知不纳入该任务：它是用户可见记录，且产品未定义保留期。账号注销后反馈正文保留，但读取路径不再返回原工号，显示“已注销成员”。

### 数据库迁移

新库仍由 `database/schema.sql` 初始化，已有库按 `database/migrations/` 顺序升级：

| 迁移 | 内容 |
| --- | --- |
| `20261209_department_accounts.sql` | 部门账号模型 |
| `20261210_tenant_scoped_relations.sql` | 为 `organization_memberships`、`join_requests` 增加 `(tenant_id, id)` 复合外键，执行前检查跨租户数据 |
| `20261210_sms_outbox_and_admin_links.sql` | 短信出库、申领限流、管理员与人员的显式关联 |
| `20261210_organization_feedback_retention.sql` | 反馈保留与去标识策略的列注释 |
| `20261212_event_todo_attachments.sql` | 个人日程/待办附件、上传意图与对象清理队列 |

迁移与基线需保持同步；执行前备份，并在隔离副本验证。
