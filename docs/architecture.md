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
  P --> L[模型]
```

杭州配置中，Java 和 Python 端口绑定服务器回环地址；Nginx 负责公网 TLS 和转发。`18443` 是旧版客户端兼容入口，迁移前应保留并验证。静态站点与 `/console/` 的路径以 `infra/hangzhou/nginx.conf` 和服务器实际配置为准。

## 服务职责

Java 拥有个人账号、JWT、日程、待办、头像、实名认证、平台管理业务。后端位于 `app/backend`，是 Maven 多模块聚合工程，**模块名即业务边界**：

| Maven 模块 | 包/职责 |
| --- | --- |
| `common` | 共享内核：错误模型、加密与密钥、联系方式索引、对象存储、审计、分页、保留期清理与 HTTP 错误输出；不得依赖任何业务模块 |
| `attachment` | 日程/待办附件上传、校验、绑定、预览与清理；依赖 `common` |
| `auth` | 账户、登录与令牌、资料、验证码、实名认证、头像、注销；依赖 `common`、`attachment` |
| `event` | 日程、重复规则与跳过日期、批量创建幂等；依赖 `common`、`attachment` |
| `todo` | 待办；依赖 `common`、`attachment` |
| `platform` | 平台账户状态、管理员管理、审计查询；依赖 `common`、`auth` |
| `admin` | `/admin/*` 管理 API 与管理员会话；依赖 `common`、`auth`、`platform` |
| `server` | 唯一可执行装配模块：启动类、`config`、`web`（全局错误与系统接口）、资源与健康检查；依赖全部业务模块 |

各业务模块内按 `controller`、`service`、`repository`、`mapper` 和 `model` 分层，Java 包仍为 `com.chronocloud.chronoflow.<domain>`。模块间只允许调用对方的公开 Service、DTO/record 与明确契约类型，不得直接引用对方的 Mapper、Repository 或持久化 Entity；模块依赖必须单向无环，具体规则与协作约定见 [`app/backend/README.md`](../app/backend/README.md)。`server` 不写业务逻辑，新增 Controller 属于对应业务模块。

数据访问使用 MyBatis-Plus；常规查询使用 BaseMapper，复杂 PostgreSQL 查询和锁通过 Mapper SQL 执行；需要组合查询或整理结果时使用 Repository，简单访问由 Service 直接调用 Mapper。Controller/Service 使用 `Request`/`Response` record；持久化投影放在 `model`，Mapper 不依赖 Repository 内部类型。`common.error` 定义不依赖 Spring Web 的 `ApiException`，`server` 的 `web.ApiErrorHandler` 统一映射 HTTP 状态和稳定 `code`；Service/Repository 不再抛出 `ResponseStatusException`。`common.storage` 提供共享 `ObjectStore`/对象删除与退避；`common.maintenance.RetentionCleanup` 负责有明确生命周期的运维记录。`server` 的 `config`、`web` 保存框架配置和 HTTP 适配。

AI 快捷识别模块位于 `app/backend/ai`（Python/FastAPI），验证 Java 用户令牌并提供日程和待办快捷识别。`app/routers` 处理 HTTP 请求，`app/services` 提供模型调用。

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
| `src/shared/styles` | 设计 token 与样式 | 新颜色必须走 token |
| `src/shared/hooks` | 跨 feature 的 UI 状态原语 | 只依赖 shared，不写业务 |
| `src/shared/native` | 原生模块类型、版本解码器和唯一访问点 | 业务不直接 import `NativeModules` |

### 网络层

两个前端的 `api` 模块是唯一请求出口，统一具备：默认超时（移动端 15s、后台 20s，上传 120s）、`AbortSignal` 合并、网络错误与业务错误分类（`isNetworkError` / `isTimeout` / `isUnauthorized`）、**401/403 全局处理**（清理会话回到登录页，同一凭证只触发一次）、以及保留 FastAPI 的 422 字段级错误（`fieldErrors`）。

不要在 `features` 里直接 `fetch`。

### 权限与危险操作（管理后台）

- 未知或缺失的 `workspace` **默认拒绝**，渲染「无权访问」，不得回落到任何工作台（`admin/src/app/App.tsx` 的 `switch`）。
- 破坏性操作统一使用 `admin/src/shared/components/confirm.tsx` 的 `useConfirmDialog()`，禁止 `window.confirm/prompt/alert`（由 `scripts/check-rules.mjs` 强制）。高危操作应要求填写原因，必要时要求手输名称二次确认。

### 页面转场（移动端）

全 App 只有**一套**转场：`mobile/src/shared/components/PageTransition.tsx`。它自行快照上一帧，因此返回时底层页面能归位；`forward` 为两层同时左移/滑入，`back` 为反向。`AppContent` 用单一 `routeKey` 推导页面身份并包裹所有标签与子页面，整屏级 Modal（实名认证、法律文本）也走同一转场。**不要在页面内另写动画。**

## 页面顺序

移动端用 `mobile/src/app/navigation.ts` 统一约束进入与退出顺序，页面不自行跳转：一层为底部标签（日历首页、待办、我的），二层为标签子页面，三层以上为同一流程内的页面。子页面只能从本标签主页进入，且只能前进到其直属下一级；越级或跨标签进入子页面会被忽略。返回顺序固定为弹层 → 子页面 / 流程页逐级回退 → 标签主页 → 日历首页；切到其他标签时进入该标签主页，返回可回到切换前的页面。页面标题由层级映射给出，各页面不再自行拼写标题。新增或调整子页面时，需同时更新该文件的层级映射、`mobile/tests/navigation.test.mjs` 与 `mobile/tests/transition.test.mjs`（后者锁定每个层级的方向语义）。

管理后台的左侧导航在切换工作台分区时只挂载当前分区的面板，分区内弹窗随分区切换关闭，弹窗关闭后回到原分区。新增分区时保持这一顺序，不跨分区保留弹窗状态。

## 数据与权限

PostgreSQL 保存业务数据；`database/schema.sql` 定义首版结构，Java 启动不自动建表。新建空库由数据库所有者初始化，Python AI 运行时使用 `chronoflow_ai` 受限角色，由 `database/scripts/provision-ai-role.sql` 配置。授权脚本授予账户 ID/停用状态、令牌撤销记录的必要读取权限，并检查 public 对象是否已有多余授权；它不应读取用户日程、待办及资料。部署时仍需审计其他 schema、函数及后续权限变更。`/ready` 只检查数据库连接及部分必需表，不能证明整个数据库结构与首版完全一致。

日程与待办的敏感内容、手机号、邮箱、短信出库手机号和批量日程内容摘要使用应用层认证加密；密文绑定用户及记录身份。联系方式按独立密钥生成精确索引，手机号另有支持后台片段检索的索引，泄露边界和轮换要求见 [敏感数据加密说明](data-encryption-plan.md)。数据库约束拒绝旧明文字段重新写入；存储迁移、两类密钥和应用必须一起部署。日程时间、重复规则和其他未列出的元数据仍在数据库可见。

用户可见的时纪号与数据库内部主键分离：初始为随机 9 位大小写字母和数字（两者均至少包含一个），冲突较多时自动扩位，区分大小写并全局唯一；用户可改为 6 至 20 位字母、数字或下划线，每年最多更改一次。行锁负责串行化同一用户的更改，号码占用表和数据库唯一索引处理不同用户的并发抢占，修改或注销后的号码保留一年。内部主键仍用于 JWT、归属及客户端会话隔离，不在个人界面显示。


Java 和 Python 必须使用同一 JWT 密钥。用户登出后该令牌被撤销；AI 验证账户状态和撤销记录。

## 外部依赖

短信、邮件、对象存储、实人认证、高德地图和模型服务均依赖对应配置及服务商；缺省环境不代表外部链路已验证。头像和日程/待办附件均为私有存储，读取使用短期签名地址。日程提醒由设备本地通知承担，最多安排最近 60 条，长时间不打开应用可能耗尽已排程提醒。

**客户端密钥边界：** `EXPO_PUBLIC_*` 与 `VITE_*` 变量会被内联进前端产物，**任何服务端密钥都不得放入**。高德安全密钥（`securityJsCode`）必须留在服务端代理，客户端只配置代理地址（`EXPO_PUBLIC_AMAP_SERVICE_HOST`）。该约束由 `scripts/check-rules.mjs` 的 `no-client-secret` 规则强制。

### 验证码生成

六位数字验证码由 `common/security/VerificationCodes.java` 统一生成：单一线程安全的 `SecureRandom`，固定补零为 6 位。认证和个人密码使用统一生成器；开发环境验证码由 `SmsDeliveryService` 或配置决定，该业务分支仍保留在原服务中。

### 路由与错误契约

`auth/security/RoutePolicy` 是公开端点、用户端点和管理员端点的单一判断来源，过滤器与 Spring Security 链共用它；新增公开或受保护路由只改这一处，并由测试覆盖。业务错误使用 `ApiException`（`common.error`），`ApiErrorHandler` 输出稳定的 HTTP 状态与 `code`，不依赖提示文案。

### 参数类型错误契约

`ApiErrorHandler` 对 `MethodArgumentTypeMismatchException` 按目标类型返回字段级错误：数字为 `int_parsing`、时间类型为 `datetime_parsing`、布尔为 `bool_parsing`，`loc` 精确到参数名（如 `["query","limit"]`）。客户端据此提示「输入应为有效数字」等可定位信息，不再一律提示日期格式错误。

### 移动端会话边界

退出、令牌失效和撤回年龄确认共用本地会话清理路径。清理后重新挂载应用界面，使日程、资料及表单草稿不跨会话保留；服务端令牌撤销尽力执行，网络失败时令牌可能继续有效至到期。

### 实名认证界面

移动端认证表单与服务商 WebView 位于 `features/profile/RealNameDialogs.tsx`，状态和请求由资料控制器提供，回跳 URL 校验由同一功能目录中的独立模块负责。应用入口只负责挂载与布局参数。

### 账号与令牌失效

用户令牌签发时写入 `ver` 声明，缺失按 0 处理。`UserTokenVersions.invalidateAll(userId)` 在用户级咨询锁下把下一个版本写入 `user_token_versions`，`UserAuthFilter` 拒绝版本低于当前值的令牌。停用账号、更换手机号、设置或修改个人密码都在同一事务内提升版本，因此停用后重新启用、或凭证变更后，既有令牌不会复活。管理员版本由 `admin_token_versions` 表维护，`AdminTokenVersions` 负责递增；停用管理员同样使既有令牌失效。`revoked_user_tokens` 只保存真实撤销令牌哈希并按到期时间清理。Python 只获得 `user_token_versions(user_id, version)` 的只读权限，按同一规则校验 `ver`。

凭证变更会撤销全部会话（含当前设备），因此移动端在换手机号或改密成功后会主动清理本地会话并提示重新登录。

### 认证错误契约

认证类错误除 `detail` 外返回稳定的 `code`：`unauthenticated`（401，令牌缺失、无效、过期或版本过旧）、`account_disabled`（账号停用）、`session_invalid`（其它可判定为会话失效的情形）、`forbidden`（普通权限不足）。前端据此区分“会话失效”与“权限不足”：普通 403 只展示错误，不清除会话。停用账号优先于版本判断，保持返回 403 的既有行为。

### 验证码发送与短信出库

个人密码操作的验证码通过 `sms_outbox` 出库表两阶段发送：业务事务内写入加密验证码与待发送记录，提交后才调用短信服务；失败按配置退避重试，永久失败时删除验证码与冷却记录，使用户可以立即重试且不会收到不可用验证码。认证验证码使用“预留后发送”状态，供应商失败时释放冷却但保留按 IP 的尝试计数。事务回滚不发送短信，也不留下出库记录。

### 列表分页

`GET /events`、`GET /todos` 保持数组响应，新增可选 `limit`/`offset`（默认与上限 500）以及 `X-Total-Count`、`X-Limit`、`X-Offset`、`X-Has-More` 响应头；移动端按 `X-Has-More` 翻页，并在 20,000 条安全上限处显式提示可能不完整。管理端列表使用 `page`/`size` 与 `{total, items}`：`/admin/admins`、`/admin/users`。授权范围、计数与分页都在 SQL 内完成，避免应用层过滤与 N+1。

### 头像与实名认证的异步边界

头像完成流程把对象存储的下载、处理与上传放在数据库事务之外，事务内只做状态迁移与补偿标记；待清理记录带“不早于”时间与租约，对象删除在事务外执行，失败按退避重试。实名认证使用显式状态机与预留租约，云认证调用不在事务内持有用户行锁；条件更新保证重复回调幂等。

### 附件上传与清理

个人日程/待办附件每条最多 5 个、单个不超过 15 MB，类型白名单为 JPEG/PNG/WebP、PDF、Word、Excel、PowerPoint 和纯文本。客户端通过预签名 PUT 直传 staging 对象；`complete` 先 HEAD 校验大小与 Content-Type，再由服务端 `CopyObject` 到最终 key 并写入未绑定附件行，避免预签名授权在有效期内重放覆盖已校验对象。保存日程/待办时在事务内锁定并绑定附件，无法绕开用户归属和数量限制。

`AttachmentCleanup` 清理过期上传意图的 staging 对象、超过 24 小时仍未绑定的附件，以及删除操作入队的对象；对象存储调用在数据库事务外执行，失败按退避重试，`NoSuchKey` 视为成功。删除日程/待办或注销账号前先查询对象键入队，再删除行，防止外键级联抹掉对象键造成泄漏。图片使用 OSS 短期签名地址在 App 内显示。OSS 默认域名会强制注入 `x-oss-force-download: true`，PDF/文本无法直接内联，因此 `GET /attachments/preview/{id}?token=...` 由 Java 代理读取对象并以 `Content-Disposition: inline` 输出；令牌为绑定附件 ID 的 5 分钟 HMAC，路径绕过 Bearer 过滤器但必须携带有效令牌。Office 文件不提供预览，继续使用下载地址交给系统应用。白名单排除 SVG/HTML。

### 系统日历同步

`expo-calendar` 负责读写设备日历，配置插件声明 Android `READ_CALENDAR`/`WRITE_CALENDAR` 与 iOS 日历权限说明。同步逻辑在 `features/calendar/systemCalendarPlan.ts`（纯函数）和 `systemCalendarSync.ts`（设备操作）中：只为个人日程创建一条专用本地日历「时纪流」，按 `nextOccurrence` 展开最近 30 天至未来 180 天的发生，每条按时间点写入标题、时间、地点和备注（开始时间与结束时间相同）；系统日历也不反向导入。

每次同步都对比当前事件与本地 AsyncStorage 中「发生 key → 系统事件 ID + 内容指纹」的记录，做增量创建、更新和删除，因此修改标题、时间、跳过某次出现或删除日程都会在下次同步时反映。单次最多写入 800 条，超出时截断并向用户说明。同步与清理共用一个串行队列，避免并发写入同一本日历；关闭同步、退出登录、切换账号或撤回同意时删除专用日历，避免下一位设备使用者看到个人日程。开关状态保存在设备本地，权限被撤销时后台同步不写入，并在界面上提示打开系统设置。清理只删除应用创建的「时纪流」日历，不触碰用户的其他日历。

### 系统分享截图

Android 的 `ShareActivity` 注册 `ACTION_SEND` + `image/*`，因此系统截屏后的分享面板会出现「时纪流」。Activity 把分享进来的图片复制到应用缓存，把路径、名称、MIME 和大小写入 `SharedPreferences`，然后打开主界面并立即结束；不把临时 `content://` URI 或外部路径交给 JS。`ChronoflowShareModule` 在主界面启动或回到前台时取走并清空待处理记录，App 让用户选择新建日程或新建待办，再把本地 `file://` 图片作为附件上传。记录超过 24 小时未取走视为过期。iOS 使用 `expo-share-intent` 生成 Share Extension 与 App Group，扩展把图片复制到共享容器后通过 scheme 唤起主应用；JS 侧通过 `ShareIntentProvider`/`useShareIntentContext` 取文件并复用同一套“新建日程/待办 + 附件上传”流程。iOS 扩展需要 EAS/Apple Developer 构建，Windows 本地只能验证配置生成，不能真机验收。

### 桌面组件

Android 使用原生 `RemoteViews` 组件（`native/widget` + `withChronoflowWidget` 配置插件）：App 全量加载后通过原生模块把「未来 7 天出现 + 未完成待办」写入 SharedPreferences 快照并刷新组件。组件为 4×2，顶部「日程 / 待办」标签切换，每类最多展示 3 条并均分剩余高度；未开始的日程按时间升序排前、已过时间的排最后，超出时底栏显示「还有 N 项」。标签页按组件 ID 保存在本地。勾选待办由原生 `AppWidgetProvider` 立即显示打勾、随后从组件移除，并把待办 ID 写入本地队列；App 启动或回到前台时读取队列、补发 `PATCH /todos/{id}`，刷新数据后再清空队列。快照不包含令牌、备注、地址或附件。`RemoteViews` 不允许加载 `android.view.View`，分隔线必须用 `TextView` 等允许的控件，否则整张组件布局会加载失败并显示空白。

iOS 使用 `expo-widgets`：App 通过 `updateSnapshot` 写入同一份数据；组件为隔离运行时，不能联网。勾选时只把待办从 props 移除并写入 `pendingSync`，WidgetKit 会持久化该 props；App 启动或回到前台时用 `getTimeline()` 读取当前条目，串行补发 `PATCH`，成功后清空 `pendingSync` 并刷新数据。`pendingSync` 合并逻辑避免 App 刷新时覆盖组件里刚点的操作。

两端的快照由 `useWidgetSync` 在账号清除时清空；提醒由 `useReminderSync` 在令牌清除时清空，系统日历条目由 `useSystemCalendar` 在账号切换/退出时清除。`useUserData` 只负责数据加载与分页状态。Android 组件每 30 分钟由系统重绘一次，iOS 由系统时间线决定；App 未运行不会主动拉取新数据。

### 数据库迁移

数据库结构以 `database/schema.sql` 为新库基线，`database/migrations/` 为已有库的增量链；`schema_migrations` 记录已应用版本。`database/migrations/20261224_architecture_hardening.sql` 引入令牌版本表、JSONB 字段、热查询组合索引、附件 `(user_id, owner_id)` 复合外键和更严格的密文格式检查，并由隔离 PostgreSQL 验证升级后与基线结构一致。

新库仍由 `database/schema.sql` 初始化，已有库按 `database/migrations/` 顺序升级：

| 迁移 | 内容 |
| --- | --- |
| `20261212_event_todo_attachments.sql` | 个人日程/待办附件、上传意图与对象清理队列 |
| `20261218_remove_conversations.sql` | 删除已停用功能的历史数据 |
| `20261218_event_batch_requests.sql` | 批量日程的幂等请求记录 |
| `20261220_sensitive_record_payloads.sql` | 敏感日程载荷与批量请求摘要存储结构 |
| `20261221_chronoflow_numbers.sql` | 为已有账户分配时纪号 |
| `20261222_contact_encryption_storage.sql` | 联系方式密文和查询索引结构 |
| `20261223_seal_sensitive_data.sql` | 两个离线数据迁移完成后启用防明文约束 |
| `20261224_architecture_hardening.sql` | 迁移台账、令牌版本表、JSON 类型、热查询索引、附件复合外键与严格加密约束 |

迁移与基线需保持同步；`20261223` 前必须执行两个 Java 离线数据迁移，不能直接按文件名连续运行全部 SQL。迁移版本记录在 `schema_migrations`；新空库只执行 `schema.sql`，已有库按部署顺序执行尚未记录的迁移。`20261209`–`20261219` 的组织/租户迁移是历史清理链，不能在新空库重放。执行前备份，并在隔离副本验证；顺序见 [部署文档](deployment.md)。

已有数据库执行 `20261219_remove_organization.sql` 删除组织相关数据，并保留个人密码和平台审计；执行前先备份并在隔离副本验证。

### 移动端装配与原生桥接

`App.tsx` 负责 Provider 与根级 Consent 挂载，`app/AppContent.tsx` 只负责应用装配和布局，整屏弹层集中在 `app/AppModalHost.tsx`。会话/隐私同意/账号注销分别由 `app/useAppSession.ts`、`app/useAccountDeletion.ts` 和 `app/useTokenState.ts` 管理；`app/useUserData.ts` 只加载日程、待办和账号资料，提醒、桌面组件、系统日历由各自 feature 的 `useReminderSync`、`useWidgetSync`、`useSystemCalendar` 订阅数据后处理。日程编辑、待办编辑和个人页内容已拆到各自 feature。公共业务规则位于 `shared/domain`（含 `schedule`、`urgency`、`mapConsent`、`routes`、`widgetDisplay`），features 目录保留兼容 re-export；`shared/styles` 的颜色全部来自 `theme.ts`，样式按 base/calendar/todo/profile/form 拆成模块并由 `appStyles.ts` 统一出口。原生模块通过 `shared/native/reactNative.ts` 获取、由 `shared/native/contracts.ts` 做结构/版本校验；Android 任务条从 `TaskBarOverlayService` 拆出场景跟踪、绘制辅助和通知格式化，`tests/architecture-boundaries.test.mjs` 和 `tests/native-rule-parity.test.mjs` 锁定目录边界、桥接 fixture 与 TS/Kotlin/Java 规则一致性。

管理端的列表控制器统一使用 `shared/hooks/usePagedQuery.ts`，请求地址集中在各 feature 的 `api.ts`，展示映射在 `shared/domain/presentation.ts`，Modal 原语与确认弹窗共用 `shared/components/modal.tsx`。角色能力判断集中在 `shared/domain/permissions.ts`。

### 应用错误与审计写入

服务层只抛出不依赖 Web 的 `ApiException`（`common.error`），`web.ApiErrorHandler` 将其余框架异常和业务异常统一映射为 HTTP 状态、`detail` 与稳定 `code`；认证过滤器使用 `web.ErrorResponseWriter` 输出相同信封。`auth.security.RoutePolicy` 同时驱动过滤器豁免和 Spring Security 的公开路由匹配。审计记录通过 `common.audit.AuditWriter` 唯一写入，`detail` 列使用 JSONB；管理端账户/管理员/审计接口和用户/管理员认证分别使用稳定的响应 record。
