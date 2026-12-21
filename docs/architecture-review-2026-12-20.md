# 架构评审记录（2026-12-20）

> 目录说明（2026-12-21 之后）：后端已拆分为 `app/backend` 下的 Maven 多模块（`common`、`attachment`、`auth`、`event`、`todo`、`platform`、`admin`、`server`）与 `ai` 模块；本文中的 `app/backend/java`、`app/backend/python` 路径是拆分前的历史路径，当前入口见 [`app/backend/README.md`](../app/backend/README.md)。

本次为只读评审，覆盖当前工作区的 Java 后端、Python 后端、管理后台、移动端、数据库 schema/迁移/SQL 以及相关约定。未修改业务代码，未连接生产数据库，未运行完整构建或测试。性能相关结论需用真实数据量和 `EXPLAIN` 验证，不代表当前已经发生故障。

## 总体结论

项目的常用约定已经比较清晰：领域分包、请求 DTO 校验、`common/security` 的认证加密与密钥轮换、外部存储调用移出数据库事务、清理队列表与退避重试、纯函数前端领域模块和测试，这些是很好的基础。

当前最影响分层、耦合和扩展性的不是零散风格问题，而是五类结构性风险：

1. HTTP 语义渗入 Service/Repository，错误码还依赖人类可读文案。
2. 大量接口用 `Map<String, Object>` 作为响应或请求体，API 契约与持久化/展示逻辑混在一起。
3. `ProfileDataService`、`EventService`、`AttachmentService` 等承担了跨领域职责，形成包级循环依赖。
4. 移动端 `AppContent` 是上帝组件，`shared` 反向依赖 `features`，同一业务规则存在多份实现。
5. 数据库没有迁移台账，账户令牌版本计数器混在撤销令牌表中，热查询索引和保留策略需要补齐。

## 高优先级问题

### 1. 分层：HTTP 错误和业务异常混用

**证据**
- Service、Repository 大面积抛出 `ResponseStatusException`：`event/repository/EventRepository.java:83-89`、`todo/repository/TodoRepository.java:36-49`、`todo/service/TodoService.java:80-145`、`auth/service/AuthService.java:76-228`。
- `web/ApiErrorHandler.java:22-51` 通过 `detail` 文案集合判断 `account_disabled` / `session_invalid`；`auth/security/UserAuthFilter.java:97-103` 也调用同一逻辑。
- 移动端 `shared/services/api.ts:32-34,50,124-128` 仍用 `detail === 'Account disabled'` 判断会话失效，未消费后端已约定的稳定 `code`。

**影响**：业务层依赖 Spring Web；修改一句提示文案可能改变客户端会话行为；新增错误类型需要同时修改异常、文案集合和前端判断。

**建议**：定义领域/应用异常（如 `NotFoundException`、`ConflictException`、`ValidationException`、`UnauthenticatedException`）和稳定的 `code` 枚举，由 `@RestControllerAdvice` 统一映射 HTTP 状态与响应；前端优先按 `code` 判断，文案仅用于展示。补齐现有拦截器写出的 JSON 统一入口。

### 2. 契约：响应 Map 化，Repository 做展示装配

**证据**
- `event/controller/EventController.java:32-50` 全部返回 `Map<String, Object>`；`event/repository/EventRepository.java:91-100` 解密后直接拼 Map；`auth/service/ProfileService.java:39-62` 手拼 15 个字段并做昵称默认值、证件号掩码、实名状态格式化。
- `todo/repository/TodoRepository.java:23-25,65-69` 返回 `TodoResponse`，与 Event 的风格不一致；`attachment/controller/AttachmentController.java:26-44`、`auth/controller/AuthController.java:23-47`、`admin/controller/AdminController.java` 也大量使用 Map。
- `platform/repository/PlatformAccountRepository.java:44-51` 在 Repository 内解密手机号、掩码和拼默认昵称，`ProfileService.java:43,117-119` 重复默认昵称规则。

**影响**：响应字段改名或新增字段时，需要同时改 SQL、Repository、Service、Controller、测试和前端类型；编译期无法发现契约漂移；Repository 难以单独复用。

**建议**：定义 `EventResponse`、`ProfileResponse`、`AdminResponse` 等 record，Repository 只返回持久化实体或查询投影，Service/Assembler 负责领域到响应的映射；请求体同样使用强类型 record（见 Todo PATCH）。在迁移期可先对新接口启用，旧接口保留适配层并标注待废弃。

### 3. 耦合：ProfileDataService 是跨领域基础设施枢纽

**证据**
- `auth/service/ProfileDataService.java:27-150` 管理 OSS 配置、客户端、签名、对象加密头；`:152-187` 又管理实名 Fernet 加解密和身份指纹。
- `attachment/service/AttachmentService.java:17,61`、`attachment/service/AttachmentCleanup.java:6,31` 直接依赖 auth 包的 `ProfileDataService`；同时 `auth/service/ProfileService.java:3,21` 又依赖 `AttachmentService`，auth 与 attachment 形成包级循环。

**影响**：附件领域被迫依赖认证包；OSS 无法用内存实现替换测试；存储、身份证密钥和一般业务加密的边界混在一起；后续换存储或轮换实名密钥风险大。

**建议**：拆出 `common/storage/ObjectStore` 接口（客户端、签名、HEAD/COPY/DELETE、服务端加密配置）与实现；拆出独立的 `IdentityCipher` 或实名领域组件；Service 注入接口，测试使用 fake。移动附件清理和头像清理共享的清理能力见问题 7。

### 4. 移动端：AppContent 上帝组件与 shared 反向依赖

**证据**
- `mobile/src/app/AppContent.tsx` 约 1007 行、44 处 hook 调用，同时承担启动恢复、会话清理、隐私同意、搜索、批量编辑、全部 tab/子页/弹窗、返回键优先级；控制器返回大量原始 setter（`features/calendar/useEventController.ts:344`、`features/todos/useTodoController.ts:403`、`features/profile/useProfileController.ts:205`）。
- `shared/domain/eventBatch.ts:6`、`shared/components/QuickEntry.tsx:6`、`shared/components/BatchEventEditor.tsx:4-6` 反向导入 `features/calendar`、`features/maps`；`features/profile/useProfileController.ts:10` 导入 `app` 的 `ProfileSubpage`，形成 app↔features 循环。
- 待办完成 PATCH 在 `useTodoController.ts:306-327,387`、`useTaskBar.ts:184-199`、`useWidgetInteractionsAndroid.ts:32-45`、`useWidgetInteractionsIos.ts:35-47` 重复；附件草稿在 `useEventController.ts:69-181`、`useTodoController.ts:80-152`、`QuickEntry.tsx:68-156`、`BatchEventEditor.tsx:66-83` 重复；五档紧急度在 `statistics.ts:13-19`、`taskbar/model.ts:119-128`、`TaskBarSettingsScreen.tsx:28-34` 重复且颜色/文案已漂移。
- `shared/components/QuickEntry.tsx:93,171`、`features/security/PersonalPasswordPage.tsx:7-36` 在组件内直接请求；`features/updates/softwareUpdateModule.ts:12`、`features/profile/avatar.ts:83` 绕过统一 HTTP 出口。

**影响**：新增一个子页或弹层要改千行文件；共享层不再是稳定底座；同一规则改一处漏一处；控制器和组件难以单测。

**建议**：拆 `AppShell`（Provider、会话门禁、全局副作用）与 feature screens；建立页面注册表与统一 `ModalHost`/弹层栈；日期、重复、紧急度等纯规则下沉 `shared/domain`；附件上传/待办更新收敛为 feature 领域服务并只暴露 `{state, actions}`；用 `scripts/check-rules.mjs` 禁止 `shared→features`、features 内直接 `fetch`、组件内直接调用 `api`、新增硬编码颜色。

### 5. 数据库：迁移台账与令牌版本表

**证据**
- `database/schema.sql:866-1001` 是 pg_dump 主体之后追加手写 DDL，仓库没有 `schema_migrations` 表或迁移框架；历史组织迁移（`20261209`）与删除组织的迁移（`20261219`）都还在目录中，无法在空库上按文件名重放，也没有“旧结构 + 迁移 = 当前基线”的自动测试。
- `revoked_user_tokens` 同时存真实撤销令牌哈希和 `uv:<userId>:<version>`、`av:<adminId>:<version>` 版本标记（`schema.sql:302-308`）；版本查询靠 `MAX(split_part(token_hash, ':', 3))` 和 `LIKE` 前缀（`auth/mapper/AuthenticationMapper.java:24-40`、Python `app/dependencies.py:43-47`），每次认证请求都会执行（`UserAuthFilter.java:76`、`AdminAuthFilter.java:80`）。版本行被清理 SQL 明确排除，会永久增长（`auth/mapper/AuthMapper.java:49-53`）。

**影响**：数据库升级依赖人工记忆，漏迁只能在运行时暴露；认证热路径做文本解析与可能的前缀扫描，且语义混杂，无法方便地加外键、审计和生命周期管理。

**建议**：引入 Flyway 或轻量 `schema_migrations` 版本表并记录校验和；将基线生成/校验纳入 CI，历史迁移归档并标注“不可全量重放”。把账户版本拆成 `user_token_versions` / `admin_token_versions`（或 `token_version` 表，含 scope、owner_id、version、updated_at），用原子 `UPDATE ... RETURNING` 递增；`revoked_user_tokens` 只保留真实撤销令牌。Python 仅额外授予版本表 SELECT 权限。

## 中优先级问题

### 6. Java 领域服务职责过重

- `event/service/EventService.java` 同时处理 CRUD、地点校验、跳过日期 JSON、重复规则校验/归一化/occurrence 计算、附件拼装；`event/model/EventRequest.java:13` 的 recurrence 是 `JsonNode`。建议抽取类型化 `RecurrenceRule`、纯 `OccurrenceCalculator`、`SkippedDates` 值对象（`EventService.java:122-236`）。
- `todo/controller/TodoController.java:35-38` 的 PATCH 接收 `Map<String,Object>`，`todo/service/TodoService.java:48-73,88-145` 手工 `containsKey`/转型/校验，错误文案中英混杂；`TodoRequest` 没有校验注解。建议 `TodoPatchRequest`（或显式 presence 包装）和类型化变更集。
- `attachment/service/AttachmentService.java`（508 行）混合上传/HEAD/复制/补偿、预览 HMAC、绑定、查询、删除和 OSS SDK 调用。建议拆 Upload/Binding/Query/PreviewToken 服务，OSS 走 `ObjectStore`，用 owner 策略替代 owner 类型 switch 分支。
- `auth/service/AuthService.java` 混合 OTP 登录注册、换手机号、绑邮箱、协议、密码登录发令牌、退出；`AuthController.java:35-40` 在控制器重复协议校验并串联两个服务；`@Transactional(noRollbackFor = ResponseStatusException.class)` 与手工 `setRollbackOnly()`（`AuthService.java:101,114,141,151,157`）使事务结果依赖注解细节。建议按用例拆服务，验证码结果显式返回，控制器只做委托。
- `EventBatchService.java:21-57` 在 Service 里用 `JdbcTemplate` 写 SQL 并直接构造加密上下文；`SensitiveRecordCodec.java:33-39` 已有 `encryptBatchHash` 却只被迁移工具使用。批量 SQL 移入 Repository/Mapper，哈希走统一 Codec。

### 7. 头像与附件的暂存上传/补偿清理重复

- `auth/service/AvatarService.java:55-123` 与 `attachment/service/AttachmentService.java:82-209` 有同构的预签名、校验、复制/上传、补偿队列、状态迁移；`AvatarCleanup.java:42-67` 与 `AttachmentCleanup.java:48-93` 有同构的 claim→事务外删除→退避重试。租约、NoSuchKey、重试等修复需要改两处。
- 建议抽取 `StagedObjectUpload` 状态机与 `ObjectCleanupQueue/CleanupWorker`，头像注入图片处理策略，附件注入类型/大小策略与绑定钩子。

### 8. admin 与 platform 两套管理服务并存

- `admin/service/AdminService.java:84-125` 与 `platform/service/PlatformManagementService.java:31-68`、`platform/service/PlatformAccountService.java:32-46` 重复管理员/用户列表、停用和审计；`AdminService.java:97-102` 又委托平台服务；`AdminController.java:26,31-33` 依赖 auth 的 `AuthService` 处理退出；`AdminMapper.java:36-41` 与 `PlatformManagementMapper.java:26-27` 重复审计写入。
- 建议合并为单一管理 Service/Repository 与领域模型，旧 `/admin/*` 仅做兼容适配；管理员退出归管理员认证组件；角色改为枚举。
- 管理端 `shared/models/api.ts:2-3` 中 `role` 只是 `string`，`App.tsx:17` 只校验 `workspace`，`PlatformWorkspace.tsx:19-30` 无条件渲染全部入口，后端实际只允许 `super_admin`；建议建立 `AdminRole`/能力表并在 App、导航和按钮处统一使用。

### 9. 认证策略和事务边界分散

- `config/SecurityConfig.java:67-69` 对任何请求 `permitAll`，拦截依赖 `auth/security/UserAuthFilter.java:29-35,42` 的路径豁免清单和 `AdminAuthFilter.java:30-34` 前缀；新增公开端需要同步改多处，遗漏会静默放行或误拦。
- 建议集中声明公开/受保护路由与授权矩阵，使用统一入口点/拒绝处理器，移除路由路径字符串与 `permitAll` 兜底。
- `AdminService.java:127-155` 的登录限流与审计使用手工摘要和每次新建 `ObjectMapper`；可统一到 common 组件并注入 ObjectMapper。

### 10. 移动端状态与 HTTP 边界

- `useUserData.ts:41-108,110-124` 兼管拉取/分页、提醒、桌面组件快照和会话清理；写操作后多处全量重载 events+todos+profile。建议按领域数据层提供按条更新和失效重取，提醒/组件/系统日历作为 feature 副作用。
- `features/profile/useProfileController.ts:13-205` 混管邮箱/手机/昵称/时纪号/头像/实名六套状态，返回 60+ 字段；`RealNameDialogs.tsx:13-17` 用 `Pick<ReturnType<typeof useProfileController>,...>` 定义 props；存在无引用组件/方法（`ProfilePages.tsx:38-104`、`useProfileController.ts:91-101`）。
- 地图同意使用多个 `useMapConsent` 实例（`AppContent.tsx:179`、`BatchEventEditor.tsx:42`），批量编辑器同意后主编辑器仍可能认为未同意；建议根部单一 Provider。
- `taskbar/native.ts:7,132` 仍保留已删除的 `organization` 枚举；`models/api.ts:1` 的 `Recurrence.end_type` 含 `never`，与 UI/保存不一致；`theme.ts` 已存在但 `appStyles.ts` 79 处十六进制色值，`QuickEntry`/`AppContent` 也有硬编码颜色。
- `mobile/native/taskbar/TaskBarOverlayService.kt` 约 2479 行，混合 UI、策略、通知、权限和调度；建议拆分可测策略对象。原生模块接口主要为手写类型断言，任务条/组件的时间、分组、文案在 TS/Java/Kotlin 各写一份且缺双端 fixture 测试。
- Expo 插件重复字符串注入与文件复制，`withTaskBarNotification.js:32-54` 未命中时静默继续；建议声明式 helper、目录级同步、失败即报错并补测试。

### 11. 管理后台可维护性

- `shared/domain/pagination.ts` 与 `shared/domain/requestGeneration.ts` 的 `readPage/pageQuery/RequestGate/appendUnique` 只在测试中使用；`useAdmins.tsx:17-33`、`usePlatformAccounts.tsx:17-41` 各自维护竞态、分页和 URL 拼接，`shell.tsx:117-141` 的分页/骨架屏未接入。
- 控制器中拼确认弹窗 JSX 与重复校验（`usePlatformAccounts.tsx:58-70`、`useAdmins.tsx:38-64`），确认弹窗与表单弹窗没有共享 Modal 原语（`Accounts.tsx:30-46`、`Admins.tsx:29-37`），可访问性行为不一致。
- API 类型过粗：`models/api.ts:22` 将 `status_history` 声明为完整 `AuditRow`，但后端 `PlatformAccountRepository.java:34-38` 返回项缺少 `actor_admin_id`；`Admins.tsx:42-45`、`Audit.tsx:28` 各自做展示映射。
- token 有两个来源：`Accounts.tsx:7`、`Audit.tsx:7` 接收 prop，`Admins.tsx:8` 依赖全局 provider；`PlatformWorkspace.tsx:25` 用 `id as Section` 绕过类型。建议统一会话 context/provider，并用配置表驱动导航。

### 12. Python 后端

- `app/routers/quick_entry.py`（283 行）同时承担 HTTP 校验、文件解析（PDF/Office/图片）、外部进程转换、提示词构造、模型调用与结果修复；建议拆 `document_extraction`、`quick_entry_service`、`prompts`，路由只做输入输出。
- `app/models.py` 声明的 SQLAlchemy 模型 `User`/`RevokedUserToken` 未被任何模块使用，`app/repositories/__init__.py` 为空；`app/services/system.py:5-29` 在服务层抛 `HTTPException`。建议删除未用模型或让数据访问真正经过 repository，并统一错误边界。

## 数据库专项（维护、可读性、效率）

### 高/中

1. **迁移台账缺失、基线与迁移链不可复现**：见问题 5。另建议每个迁移显式事务和前置检查，历史迁移归档。
2. **令牌版本计数器混表**：见问题 5。若暂不拆表，至少增加 `kind/owner_id` 列、索引并停止永久追加版本行。
3. **热查询索引不匹配（需真实数据量验证）**：
   - `events` 列表按 `user_id` 过滤并按 `start_at,id` 排序（`EventMapper.java:26-37`），当前只有单列索引；建议 `events(user_id, start_at, id)`。
   - `todos` 列表按 `user_id` 过滤并按 `completed, created_at DESC, id DESC` 排序（`TodoMapper.java:29-35`）；建议 `todos(user_id, completed, created_at DESC, id DESC)`，当前 `ix_todos_due_at` 在仓库中无对应查询，可确认后删除。
   - 平台状态历史按 action/target_type/target_id 过滤并按 id 排序（`PlatformAccountMapper.java:29`），缺 target 索引；审计列表按 action 过滤并按 id 排序（`PlatformManagementMapper.java:22-25`），缺 `(action, id DESC)`。
   - `verification_sends` 的 15 分钟计数缺 `(subject_key, sent_at)`、`(ip_key, sent_at)`；`personal_password_attempts` 清理按 `created_at`，当前只有两个复合索引（`PersonalPasswordMapper.java:14-17`），建议补 `created_at` 索引并把清理移出登录事务。
4. **表生命周期缺失**：`event_batch_requests` 没有 `created_at`、过期或清理逻辑（`EventBatchService.java:37-54`）；`sms_outbox` 生产代码没有删除语句，`sent/failed` 会永久保留；`verification_challenges` 过期行仅在按 subject 使用时删除；`admin_audits` 当前仓库无读写但仍被授权且无清理。建议明确保留期并增加定时批量清理，批量幂等窗口不能随意设为短时间。
5. **附件归属约束不足**：`attachments` 仅用 `num_nonnulls(event_id,todo_id)<=1`（`schema.sql:911-927`），没有数据库级保证 `attachments.user_id` 与归属的 event/todo 的 user 一致；events/todos 对 user 默认 NO ACTION，而 attachments 对 user/event/todo 为 CASCADE，删除策略不一致。建议增加 events/todos `UNIQUE(user_id,id)` 与 `(user_id,event_id)`、`(user_id,todo_id)` 复合外键，统一级联策略并用账号/事件删除测试覆盖。
6. **密文唯一索引冗余**：`ix_users_phone`、`ix_email_bindings_email`（`schema.sql:711-721,767-774`）建在随机 nonce 的密文上，实际不承担去重；去重依赖 `phone_index`/`email_index`。建议确认无按密文等值查询后删除这两个索引，并把 `phone_index`/`email_index` 重建为非 partial UNIQUE。
7. **JSON 存 text，约束只校验前缀**：`events.recurrence`/`skipped_dates`、`event_batch_requests.event_ids` 为 text，`audit_logs.detail` 为 json；数据库无结构校验，畸形数据到应用读取时才暴露。`encrypted_name`/`encrypted_id_number` 使用另一套 Fernet 格式且没有 CHECK（`schema.sql:269-278`、`ProfileDataService.java:152-180`），不在 `cf1` 轮换工具覆盖范围。建议 JSON 列迁移 jsonb（或 integer[]），加密 CHECK 提升为完整格式正则，实名字段补约束并纳入轮换/审计文档。
8. **清理/重放批处理**：`AttachmentCleanupMapper.java:31-36` 的 `deleteOrphans` 无 LIMIT，积压时单事务删除量可能很大；清理认领查询 `ORDER BY id`（`AttachmentCleanupMapper.java:49-63`）而索引在 `next_attempt_at` 上；建议分批删除并改为 `ORDER BY next_attempt_at,id`。`EventBatchService` 重放逐条查事件，建议一次 `id = ANY(?)` 批量取回。

### 低/整理

- 物理 schema 约定不统一：旧表 integer+serial、新表 bigint+IDENTITY；`ix_` 索引与其他命名混用；表注释只覆盖部分表；`events/todos` 的明文字段被 CHECK 强制为空、`sms_outbox.phone_protected` 被强制为 true，属于迁移兼容遗留（文档已说明），建议在确认旧版不可回退后集中清理。
- `user_phone_fragments` 全子串展开（11 位手机号约 66 行/用户，长号码更多），账号量大时存储和索引会放大；建议明确后台搜索粒度，必要时限定固定长度片段，并补 `created_at` 便于审计清理。
- 分页使用 OFFSET（事件/待办、管理端审计等），深分页需评估 keyset 分页；认证过滤器每个请求执行 disabled/revoked/version 多次查询，可在拆表时合并查询。

## 做得好的地方（保留）

- `common/security` 的版本化 AES-GCM 信封、按记录 AAD、独立盲索引、离线迁移/轮换工具和数据库“禁止明文回写”CHECK 是清晰且可测试的基础。
- 头像/实名/附件把外部 IO 放在数据库事务外，配合补偿标记、租约清理和退避重试；`AttachmentService` 的预签名→HEAD→COPY→绑定流程有明确状态语义。
- 数据库角色最小权限脚本、审计表只增不改、`SECURITY DEFINER` 清理函数的保留期下限和批量上限。
- 移动端 `shared/domain` 纯函数、`PageTransition` 单一转场、统一 API 超时/Abort/401 去重、`AppDialog` 队列、系统日历串行队列；管理端统一的 `useConfirmDialog` 和会话失效分类。
- 现有测试对纯函数、敏感数据迁移/轮换、数据库角色、并发时纪号、头像/附件清理等关键路径提供了较好的回归基础。

## 建议修复顺序

1. **先立边界，不动行为**：引入错误 `code` 与领域异常、统一 HTTP 映射；把响应从 Map 逐步迁到 record/Assembler；前端消费 `code`；补接口契约测试。
2. **拆基础设施和上帝服务**：`ObjectStore`/`IdentityCipher`/`TokenSigner`；`RecurrenceRule`/`OccurrenceCalculator`；`StagedObjectUpload`/`CleanupWorker`；再拆 `EventService`、`AttachmentService`、`AuthService`，同步合并 admin/platform。
3. **移动端结构重构**：先拆 `AppContent`、页面注册表和统一弹层；再把 shared→features 依赖倒置、待办完成/附件草稿/紧急度收敛，最后上静态规则门禁。
4. **数据库迁移与性能**：先建迁移台账和 CI 基线校验；拆令牌版本表；在只读副本用 `EXPLAIN` 验证后补组合索引、清理生命周期和附件复合外键。
5. **前端与测试收尾**：管理端角色能力模型、统一列表 hook/Modal/分页；原生模块契约与 fixture 测试；拆分 Java 集成大测试，增加服务级测试。

## 验证备注

本次未运行测试或真实数据库。上述性能判断（索引、分页、前缀查询、清理批处理）建议在只读副本上验证执行计划；索引和数据生命周期变更应配合迁移脚本、回滚说明和隔离数据验证。特别不建议在生产高峰执行 `EXPLAIN ANALYZE`。

## 修复状态（2026-12-20 本地复核）

本记录中的高风险项均已在工作区处理：错误模型与路由策略、类型化响应与领域对象、对象存储/实名密钥拆分、移动端装配/shared 边界/重复规则与 HTTP 出口、数据库迁移台账与令牌版本表、热查询索引、附件复合约束、JSONB 与保留期清理。管理端与移动端各自的遗留项、需要真机或真实第三方服务验证的行为，以及需要用户决策的保留策略/存储粒度，见 `docs/WORK-HANDOFF.md` 的接续记录。当前结论仍以本地静态与可自动化验证为准，不代表生产环境已部署。

第二轮本地收口：移动端 AppContent/会话与数据编排拆分、样式按领域拆分并统一颜色 token、Android 任务条拆出场景检测/绘制/格式化并通过 Kotlin 编译；详见 `docs/WORK-HANDOFF.md` 第二轮记录。仍待真机或用户决策的事项保持不变。
