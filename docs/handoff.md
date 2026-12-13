# 工作交接

**更新：** 2026-12-12。本文描述当前工作区，不代表生产环境已部署或完成验收。

## 2026-12-13 iOS 分享扩展

iOS 使用 `expo-share-intent@9` 生成 Share Extension（仅图片），`disableAndroid: true` 保留 Android 自有 `ShareActivity`。`ShareIntentProvider` 只在 iOS 渲染；`useIncomingShareIos` 读取共享文件后复用新建日程/待办与附件上传流程。已通过 TypeScript 与插件配置检查；Windows 无法构建/真机验收，需 EAS + Apple Developer。`app.json` 为 1.0.12 / versionCode 32 / buildNumber 10。

## 2026-12-13 系统分享截图

Android 新增 `ShareActivity`（`ACTION_SEND` + `image/*`），系统截屏后的分享面板会出现「时纪流」。收到图片后复制到应用缓存并写入待处理记录，主界面启动/前台时由 `ChronoflowShare` 原生模块取走，弹窗让用户选择新建日程或新建待办，再把本地图片作为附件上传；超过 15 MB 或超过 24 小时的分享会被拒绝/视为过期。iOS 未提供 Share Extension。

验证：`cmd package query-activities` 能查到 `.share.ShareActivity`；用 MediaStore 图片模拟分享后成功生成缓存文件与待处理记录，App 启动后弹出「收到截图」并可进入新建日程编辑器。联网后复测成功：分享图片上传为 205 KB 的日程附件。`app.json` 已提升到 1.0.12 / versionCode 32 / buildNumber 10。

## 2026-12-12 系统日历同步

已加入「我的 → 设置 → 同步到系统日历」：使用 `expo-calendar` 创建本机专用「时纪流」日历，把个人日程按最近 30 天至未来 180 天展开写入（重复规则与跳过日期由 `nextOccurrence` 展开，每条按时间点显示（开始时间与结束时间相同）），并通过 AsyncStorage 中的发生记录做增量创建/更新/删除。关闭同步、退出登录、切换账号或撤回同意时删除专用日历；组织日程不同步。

验证：移动端 typecheck、32 个测试文件和规则检查通过。Android debug 包（1.0.10 / versionCode 30）已真机验证：授予日历权限后创建本地账户日历「时纪流」并写入当天 5 条日程（开始时间与结束时间相同，备注同步）；新建日程后系统日历自动新增，改名后同一系统事件更新，删除后系统事件消失；关闭同步后「时纪流」日历被删除。测试机无网络，验证时通过本机代理访问生产 API。**`expo-calendar` 是原生模块，必须重新构建 Android/iOS 安装包**；iOS 只做了 TypeScript 检查，未构建未验收；尚未发布 APK、未更新 `app_version.json`。

## 2026-12-12 桌面组件

已加入 Android/iOS 桌面组件：展示今日日程和未完成待办，Android 可直接勾选。Android 使用原生 RemoteViews（`native/widget` + 配置插件），勾选时立即显示打勾并从组件移除，动作写入本地队列，App 启动/前台补发 PATCH；iOS 使用 `expo-widgets`（勾选写入组件持久化 props，App 打开时通过 `getTimeline()` 补同步）。设置页新增「添加桌面组件」入口。

2026-12-12 改版：Android 改为 4×2，顶部「日程 / 待办」标签切换，每类最多显示 3 条并均分高度，超出时底栏显示「还有 N 项」；iOS 同步支持标签切换。改版时发现 `RemoteViews` 不允许 `<View>`，原布局分隔线导致组件加载失败、桌面只显示空白卡片；已改用 `TextView` 分隔线。另补装 `expo-splash-screen`，修复桌面组件冷启动进程因缺少 `SplashScreenManager` 崩溃的问题。

验证：Android debug 包已安装到测试机，原生组件显示今日日程/待办；点击勾选后**立即显示打勾**，约 280ms 后从组件移除，且不依赖 App/JS 进程；打开 App 后本地队列补发 PATCH，服务器确认对应待办 `completed=true`。4×2 改版后的布局已通过编译，组件选择器也重新列出了「时纪流 4×2」；仍需在真机重新添加组件确认最终视觉与标签切换。`app.json` 为 1.0.10 / versionCode 30 / buildNumber 8；未发布 APK、未更新 `app_version.json`。iOS 仅通过 TypeScript 检查，Windows 无法执行 iOS prebuild/build，需 EAS + Apple 账号后验收。

## 2026-12-12 个人日程/待办附件

已实现个人日程与待办的附件功能：每条最多 5 个、单个 ≤15 MB，支持 JPEG/PNG/WebP、PDF、Word、Excel、PowerPoint 和纯文本。后端采用预签名直传 OSS staging → HEAD 校验 → 服务端 CopyObject 到最终 key 的两阶段流程，新增 `attachments`、`attachment_upload_intents`、`attachment_object_cleanups` 三张表；事件/待办响应内嵌 15 分钟签名地址，文档强制下载。移动端新增 `expo-document-picker`、附件选择/上传/预览组件和事件/待办表单入口。

验证：前端 `npm run verify` 全部通过（移动端 30 个测试文件、管理端 6 个）；Java 92 项单元测试通过；**`BusinessApiIntegrationTest` 与迁移测试因本机无 Docker 未运行**，需在有 Docker 的环境补跑 `./mvnw -o verify`。**Android 安装包尚未重新构建**；`expo-document-picker` 是原生模块且 OTA 关闭，必须构建新包（`app.json` 已提升到 1.0.8 / versionCode 28 / buildNumber 6）后才能在真机使用文档附件。部署前需执行 `database/migrations/20261212_event_todo_attachments.sql` 并重跑 `provision-app-role.sql`。

## 本轮执行计划

2026-12-10 17:20（北京时间）开始本轮工作。用户随后明确要求先全量审查、再统一修复：先逐模块检查 Java、Python、Admin、Mobile，以及数据库、基础设施和文档，记录问题与未验证项；完成审查后集中修复、串行验证并整理交付。审查阶段保留现有工作区修改，不继续修改产品代码。每阶段汇报进度；原定 4–6 小时为估计，不能作为缩减全量审查或虚报完成的依据，达到该范围仍未完成时如实报告。本轮不构建 APK。

## 2026-12-10 20:25 杭州上线

杭州服务器（`8.136.20.182`，域名 `chronocloud.top`）已从旧镜像升级到本仓库版本：

- 镜像：`chronoflow-ai:2.1.0`、`chronoflow-business:2.1.0`，构建自 `11d80ff17f7b`；摘要记录在服务器 `/root/cfdeploy/deploy-record.txt`，本机清单为 `dist/release/images-2.1.0-11d80ff17f7b.txt`。
- 数据库：备份 `db-20261210T122008Z.dump` 后应用三个 20261210 迁移；新增 `chronoflow_app` 最小权限角色，Java 已以该角色连接。
- 配置：Nginx 站点配置替换并通过 `nginx -t`；AI 容器改用独立证书副本 `/opt/chronoflow/certs/chronocloud.top`，并加 certbot deploy hook。
- 验收：三个容器 healthy；`/api/health`、`/api/ready` 200；`/`、`/console/` 与静态资源 200；`/api/todos`、`/api/ai/*`、旧 `18443` 入口未认证均 401；Java 运行角色为 `chronoflow_app`，建表/读 AI 表/改审计均被拒绝。
- 回滚：`AI_IMAGE=chronoflow-ai:2.0.0 BUSINESS_IMAGE=chronoflow-business:0.5.1` 重建，并恢复 `/root/cfdeploy/nginx-<ts>.conf`；详见服务器发布记录。

本次部署的镜像是 `11d80ff`，而 Nginx 与 Compose 的后续修正（`2ee54c1`、`b666e7c`）只属于运行配置，不改变镜像内容。

随后（2026-12-10 20:50）发布 Android 1.0.7（versionCode 27）：APK 由当前源码构建，正式证书签名，`sha256=740ec207c93f6a8f5fed5e4c98ce98afa7dad8e893e6883a3466436a99c3fee3`、`size=103884959`，已上传至服务器 `downloads/ChronoFlow-Android-v1.0.7.apk`；`app_version.json` 同步更新并重建为 `chronoflow-ai:2.1.1` / `chronoflow-business:2.1.1`（git `3d1b074103d2`）。`/api/app/version?platform=android` 返回 1.0.7，APK 下载 200 且长度与元数据一致。未在真机安装验证升级路径与功能。

## 2026-12-10 20:10 修复结果

全量审查的 76 项已逐项处理，逐条状态与证据见[全量审查记录](full-review.md#修复结果2026-12-10-2010-复核)。摘要：

- Java：`./mvnw -o verify` 160 项通过；新增用户/管理员令牌版本、认证错误 `code` 契约、`POST /auth/consent`、短信出库、列表分页、头像与实名认证状态机、数据保留任务。
- Python：42 项测试通过；工具审计 Cookie 脱敏、会话与历史分页、事件循环去阻塞、MCP 生产校验、流式资源预算、令牌版本校验。
- Admin：类型检查、6 个测试文件与构建通过；请求竞态、确认弹窗、会话失效分类、站内通知、分页契约适配。
- Mobile：类型检查、29 个测试文件通过；分页、地图同意、实名域名白名单、提醒窗口、统计刷新、更新包版本绑定、组织待办、SSE 心跳兼容。
- 基础设施：镜像非 root、证书最小挂载、依赖哈希锁与镜像 digest、数据库最小权限角色、跨租户约束迁移、CI 规则与补丁校验。

本轮未完成或只能由环境执行的部分集中在[全量审查记录](full-review.md#仍需环境或运维执行)：真机与模拟器验收、真实短信/邮件/对象存储/实人认证/模型、部署执行与 CI 实跑，以及 `docs/` 等目录纳入版本控制与推送范围确认。

## 当前状态

项目包含 Java 业务服务、Python AI 服务、Admin 管理后台和 Mobile 客户端。模块职责、接口和数据边界见[系统架构](architecture.md)和[接口约定](api.md)。本工作区已初始化 Git，`main` 的首个提交 `c7fc049` 和前端测试钩子修复 `7fa4e34` 已推送至 `XAXINAN/chronoflow`；按用户指定范围，远端包含 `app`、`database`、`infra` 和 `README.md`。根目录的 `docs`、`scripts`、`.github`、`package.json`、`.gitignore` 和 `.dockerignore` 仍仅在本地，远端 README 的部分链接和根目录命令暂不完整。本地之后还有未推送的源码和 README 修改，具体以 `git status` 为准。不要将真实环境文件、密钥和构建产物加入提交。

近期审查已处理管理员令牌退出撤销、前端会话失效判断、生产 AI 数据库密码传递、Nginx 安全响应头继承和 AI 会话列表查询。移动端根目录的本机调试脚本及含账号信息的截图已移到工作区外的本机受限归档；正式构建入口仍是 `app/frontend/mobile/scripts/build-tencent-apk.sh`。归档位置为 `~/.local/share/chronoflow-cleanup/20261210-workspace/`，不应作为部署输入。

项目全量架构、安全和上线审查仍在进行，不能据此认定已经达到企业级上线要求。此前的[前端评审](archive/frontend-review-wechat-standard.md)和[修复记录](archive/frontend-fixes.md)已归档到 `docs/archive/`，属历史资料，其中的结论、文件路径和数量应以当前源码及测试为准。

## 模块状态与后续工作

| 范围 | 当前证据 | 尚需完成 |
| --- | --- | --- |
| Java 业务服务 | 已审查认证、令牌撤销、部门权限、导入及上传等路径；历史 PostgreSQL 集成测试有通过记录。生产 profile 配置及认证过滤器的单元测试共 6 项通过，包含新旧用户令牌类型检查。 | 新增的用户令牌签发集成测试尚未运行；监听地址和上传限制也需复验。还需验证实际代理来源地址、并发授权及外部服务。 |
| Python AI 服务 | 当前 SQLite 测试 25 项通过，覆盖身份隔离、认证数据库故障、令牌类型与用户编号范围、会话重试、缓存头、工具脱敏和配置校验。临时 PostgreSQL 17 集群验证了 AI 角色的部分必要权限、敏感列不可读及拒绝多余 PUBLIC 表授权；使用受限角色运行的 AI HTTP、SSE、重试、锁冲突与连接中断检查通过。隔离测试库中跨进程锁冲突及释放后重新获取也已通过，该次使用数据库所有者账号。 | 受限角色下的跨进程锁和完整权限矩阵仍需验证；模型、工具和真实网络异常需端到端验证。 |
| Admin | 最近串行运行的 3 个测试文件通过，已处理登录、部门切换、导入和会话状态的部分问题。 | 最近请求头修改后需重跑类型检查；近期交互与异步切换修改需浏览器验证；需复查全部角色权限和构建产物。 |
| Mobile | 最近串行运行的 14 个测试文件通过，已处理令牌迁移、会话清理、聊天恢复、地址解析和 Expo 插件加载的部分问题。工作区存在 2026-12-10 11:20 的 Release APK，包版本为 1.0.6（26）。 | 最近请求头和令牌存储修改后需重跑类型检查；安装包与当前源码的对应关系尚未核实；发布前需验证安装包来源，并在模拟器及目标真机验证登录、账号切换、注销、日历、实名认证回跳和 AI。 |
| 架构与上线资料 | 已有架构、接口、部署及发布文档；本地数据库和管理端开发监听已收紧。 | 继续检查模块耦合、重复实现与目录归属；Nginx 配置需在部署环境执行语法及实际转发验证，实际生产状态未核实。 |

### 2026-12-10 18:00 改进轮

本轮集中消除重复实现、收紧若干数据安全边界并整理文档结构，详细清单见[全量审查记录](full-review.md)的「本轮修复」。要点：验证码生成统一到 `common/security/VerificationCodes.java`（原 7 处重复）；删除 Python 无调用的 `model_text()` 与移动端无引用的 `green` 导出；站内通知改由 `OrganizationNotificationService` 承载；移动端启动恢复统一使用认证失效判定（普通 403 不再清除令牌）；参数类型错误按数字/时间/布尔分别返回；SMTP 启用 STARTTLS 时强制要求；两个 PostgreSQL 检查脚本拒绝可重定向连接的环境变量；管理端 README 按实际目录重写；历史评审资料移入 `docs/archive/`。

本轮已执行并全部通过：Java `./mvnw -o verify`（75 项，含 Testcontainers PostgreSQL 迁移与业务集成）、Python `python -m unittest discover -s tests`（25 项）、移动端 `npm run verify`（类型检查 + 14 个测试文件）、管理端 `npm run verify`（类型检查 + 3 个测试文件 + 构建）、`node scripts/check-rules.mjs`（100 个文件）。SMTP 对端行为、真实第三方服务、真机与部署环境仍未验证。

优先处理：① 受控环境验证 Java 与 PostgreSQL 的安全和迁移路径；② 完成当前版本 Android 构建和设备验收；③ 复查 Admin、Mobile 的身份切换和关键业务；④ 核对部署、备份回滚、外部服务及清理范围。不要对仍可能属于业务、验收或用户数据的文件仅凭名称删除。

源码重复实现应按职责和行为整合；所谓 AI 查重率没有统一、可验证的客观数值，本工作区尚无指定检测工具或基线，不能声称达到某个比例。

## 验证与发布

从[开发与测试](development.md)运行检查。最近已运行前端类型检查、测试及 Admin 构建；Java 使用 Testcontainers 的 PostgreSQL 集成测试和 Python 测试也曾通过。修改后应按涉及模块重新运行检查；`npm run verify` 仅覆盖前端，不代表后端或完整上线验收通过。

工作区的 `app/frontend/mobile/android/app/build/outputs/apk/release/app-release.apk` 可读取包信息，文件时间早于近期部分源码修改；仅凭文件时间不能确定它对应的源码。用户反馈 DSH 已构建 APK，但该文件是否为其产物仍需确认。发布前按[移动端发布](mobile-release.md)核实构建版本并在目标设备验证；外部短信、邮箱、对象存储、实名认证和 AI 服务也需在授权的测试环境单独验证。服务器实际版本、健康状态和部署配置应在发布时核验，不能从本地文档推断。

Python 服务的 `requirements.txt` 使用版本范围，且传递依赖未锁定，生产构建目前不可复现。发布前应在与目标 Python 版本和架构一致的干净环境生成并验证依赖锁定及哈希，完成相关检查后再部署；不要直接使用现有开发环境的依赖快照作为生产锁文件。

## 已知事项

- 地图使用的高德安全代理此前尚未部署；上线前核实代理和密钥配置，并验证地图与地点搜索。
- 部门账号及相关迁移仍在开发。新库使用 `database/schema.sql`，已有数据库升级前应备份并在隔离副本验证迁移，详见[开发与测试](development.md)。
- AI 默认关闭；启用前需同时配置客户端和服务端开关、模型凭据、受限数据库角色及相应发布条件。
- 生产密钥、环境文件和数据库不能提交到代码仓库。生产上线、备份、回滚及证书检查见[部署与运维](deployment.md)。
- 前端单元测试不能替代真机、并发、权限隔离、生产配置和第三方服务验收。
