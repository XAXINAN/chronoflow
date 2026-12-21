# 时纪流工作交接

> 目录说明（2026-12-21 之后）：后端已拆分为 `app/backend` 下的 Maven 多模块（`common`、`attachment`、`auth`、`event`、`todo`、`platform`、`admin`、`server`）与 `ai` 模块；本文中的 `app/backend/java`、`app/backend/python` 路径是拆分前的历史路径，当前入口见 [`app/backend/README.md`](../app/backend/README.md)。

交接时间：2026-12-20。用户说明项目尚未正式上线，不需要把持续运行和定期备份当作当前重点。

## 先看这里

- 工作区：`/home/jiang/develop/chronoflow`；当前分支 `codex/release-mobile-1.0.5`，基线提交 `bdb7f05`。工作区有大量**尚未提交**的改动和新增文件，不要执行 `git reset --hard`、`git clean`、Expo 重新预构建或其他覆盖操作。继续工作前先看 `git status` 和实际文件。
- 当前需要交接的用户问题是：**盘点软件实际使用了哪些阿里云服务**，以及协助处理杭州 ECS 系统盘加密。用户最后进入过镜像加密复制界面，曾说目标地域无法选择杭州；目前仅看到 ECS 服务密钥 `alias/acs/ecs` 的截图，**没有收到加密复制成功或换盘成功的确认**。不要假设云盘已经加密。
- 用户明确说过：数据库和 OSS 现有数据可以清空，但**管理员账号保留**。业务数据已实际清空；后续不要再擅自重置或删除备份。
- 用户要求把项目密钥汇总到桌面，已建立 `C:\Users\jiang\Desktop\时纪流-项目密钥与恢复资料.txt`。**这是明文敏感文件，包含服务器 SSH 私钥、管理员密码、云服务密钥、数据库和应用密钥、TLS 私钥、备份私钥及口令和高德配置。不要把它上传给外部模型、粘贴到聊天、终端输出或加入代码仓库。** 如确需操作凭据，应由用户在可信的本机环境提供或使用。

## 阿里云和相关服务盘点

以下“已配置”依据当前运行容器的非空配置，不代表已经验证云端余额、授权、实际计费或每条业务调用成功：

| 服务 | 当前用途和状态 |
| --- | --- |
| 云服务器 ECS | 杭州实例 `i-bp10cx7cw6ftfn10e2pv`，公网 IP `8.136.20.182`。运行 Java、Python AI、Docker PostgreSQL 和 Nginx。 |
| ESSD Entry 云盘 | 20 GiB 系统盘 `d-bp10cx7cw6ftfn0xgr37`。用户提供的控制台信息显示**未加密**，且当时无云盘快照。应用配置和数据库位于该盘。 |
| OSS 对象存储 | 头像及附件的暂存和最终文件；应用身份已配置。用户确认 Bucket 默认服务端加密为 **OSS 完全托管、AES256**。用户说明版本控制从未启用；此前按用户授权清空了当前对象。 |
| 阿里云短信 | 已配置 `SMS_PROVIDER=aliyun` 及发送所需参数，用于手机号验证码。未在最近一次上线检查中实际发送短信。 |
| 阿里云邮件推送 DirectMail | 已配置，用于邮箱绑定验证码。未实际发送验证邮件。 |
| 阿里云智能核身 CloudAuth | 已配置，用于可选实名认证和活体核验。未实际发起真实身份认证。 |
| 阿里云百炼 / DashScope | Python AI 服务已配置 API key；当前配置的模型服务主机属于阿里云北京地域的 `maas.aliyuncs.com`。不应根据代码默认值断言当前模型名称或账单。 |
| KMS ECS 服务密钥 | 控制台出现 `alias/acs/ecs`，由阿里云管理，可用于 ECS 云盘/镜像加密。**它不表示当前系统盘已经加密**；具体创建时间未知。 |
| 高德地图 | 移动端使用高德地图 JS API 和地点搜索；本地 `app/frontend/mobile/.env.local` 已配置公开客户端参数，服务器 Nginx 高德代理及安全密钥配置文件存在。高德与阿里巴巴生态相关，具体账户及计费归属需用户确认。 |

当前 PostgreSQL 是 ECS 上的 Docker 容器，**不是已确认的阿里云 RDS**。域名注册商、DNS、CDN、其他阿里云产品和实际付费项目尚未从控制台核实；不要根据域名或 `alicdn.com` 静态资源推断已购买 CDN。HTTPS 证书当前来自 Let's Encrypt。

## 已完成的代码和环境工作

1. Java 应用对日程、待办的敏感内容和位置，以及用户手机号、邮箱和短信出库手机号进行应用层加密；联系人精确查询和手机号片段查询使用独立密钥的索引。相关代码在 `app/backend/common/src/main/java/com/chronocloud/chronoflow/common/security/`，方案及索引泄露边界见 `docs/data-encryption-plan.md`。
2. 结构迁移依次为 `database/migrations/20261220_sensitive_record_payloads.sql`、`20261221_chronoflow_numbers.sql`、`20261222_contact_encryption_storage.sql`；两项 Java 数据迁移成功后执行 `20261223_seal_sensitive_data.sql`。**不能把所有 SQL 不加区分地连续执行。** 已在实际服务器迁移并验证；当前 `database/scripts/audit-sensitive-storage.sql` 的 11 项违规计数均为零。
3. 时纪号由系统分配，大小写不敏感唯一；用户一年可修改一次。移动端页面显示时纪号而不是内部自增 ID。后端、管理端和移动端源码均有相应改动。
4. 头像上传在客户端压缩缩放并保持完整画面，后端再次处理成目标尺寸；具体见 `avatarPreparation.ts` 和 `AvatarImage.java`。安卓真机或模拟器尚未验证。
5. 用户授权清空业务数据并保留管理员：已清空全部 20 张非管理员表，12 个非管理员序列的下一次取值重置为 1；管理员表保留。Java 和 Python 的 JWT 密钥同时轮换，旧登录会话失效，避免旧用户 ID 被重新分配时复用旧会话。管理员 `chronoflow_admin_xaxinan` 的密码未变，登录、手机号片段查询和时纪号查询已验证。
6. 管理端新静态文件已发布，HTTPS 入口、JS 和 CSS 均校验通过；旧入口文件保存在服务器候选发布目录中。内部安卓调试包位于 `app/frontend/mobile/android/app/build/outputs/apk/debug/app-debug.apk`，已包含 JS bundle、签名校验通过，但没有设备验证，不能保证实际运行时完全不依赖 Metro。它不是正式发布包。

## 服务器与部署

- 环境处于运行状态但用户明确表示**尚未正式上线**。部署 Compose：`/opt/chronoflow/infra/hangzhou/compose.yaml`；三份环境文件和敏感变量位于 `/opt/chronoflow/infra/`，权限为 root-only。不要输出、提交或发送其内容。
- 当前 Java 容器 `chronoflow-mobile-api-java-api-1` 使用镜像 `sha256:1e68791dcf572b0a589b6cffd2d74fc400b314e873efa158a5492fc8235e01ca`；JAR SHA-256 为 `5ae5592830f8b5b7d8bd252d79242cc1cb07c4aa074beae547fe256daf4e682c`。它基于此前线上镜像构建，因为服务器当时无法访问项目锁定的 Docker Hub 运行时；它是基于未提交工作区的候选构建，不要误标为正式可复现发布镜像。
- Python 容器 `chronoflow-mobile-api-api-1`；数据库容器 `chronoflow-mobile-api-postgres-1`。交接时三个容器均 healthy。数据库没有对宿主机发布端口，但 PostgreSQL TLS 未启用；当前使用同主机 Docker 网络。
- 服务器候选材料：`/opt/chronoflow/releases/encryption-candidate-5ae5592830f8/`。上线前配置和数据库都已加密备份；对系统盘操作前仍需核实当前状态并重新准备一致性备份。
- 自动备份尚未启用。用户尚未确认此前提出的保留周期；用户说目前不必把持续运行作为重点。可用 `scripts/backup-container-postgres-encrypted.sh` 手动备份本机 Docker 数据库；详见 `docs/deployment.md`。

## 加密备份和恢复

- 备份私钥和口令由用户保管，本机路径在桌面密钥资料中；服务器只导入了备份公钥。数据加密密钥与联系人索引密钥独立，已有加密副本。**丢失任一必需私钥、口令或数据密钥可能导致不可恢复。**
- 本机 `/home/jiang/.local/share/chronoflow-backup-key-16dJhmkm/` 有迁移前、迁移后、数据重置前后及旧备份的加密文件。旧明文备份原件已按用户明确授权删除，逐文件核验过加密归档。文件删除不保证擦除底层旧块或日志。
- **重置前的加密备份和旧归档仍含已清空的历史数据。** 不要声称“所有备份都已清空”；如用户要求永久删除历史数据，先明确备份范围并获得指示。
- 曾将迁移后生产备份恢复到本机内存文件系统的隔离 PostgreSQL，使用实际数据密钥验证密文与索引并完成 11 项审计。系统盘替换会释放原盘，不能依赖旧盘快照直接回滚新盘；参见 `docs/deployment.md`。

## 验证证据与限制

- Java Surefire 报告：147 个测试、0 失败、0 错误、0 跳过；移动端测试 40 个通过。数据库敏感字段迁移、加密备份与恢复、受限数据库角色、并发时纪号等均有隔离环境验证。
- 实际服务器迁移后曾验证已有账号手机号解密、时纪号、管理员真实登录和搜索；之后用户要求重置数据，当前用户表为空。重置后验证管理员密码哈希未变，旧密钥签发的会话被拒绝，新密钥认证可用。不要创建测试用户污染当前空数据，除非用户要求。
- 最后一次确认 Java/AI/PostgreSQL 容器健康，Java `/ready` 为 200。手机没有设备或模拟器，头像和时纪号尚未实机检查。
- 管理员初始密码、SSH 私钥和云访问密钥均不可放进交接消息。桌面文件受限于当前 Windows 用户，但仍为明文；建议用户自行转存到安全位置。

## 建议接手顺序

1. 先向用户说明上面的阿里云服务清单，区分“已配置”和“实际调用/计费已验证”。不要再追问 OSS 版本控制，用户已说明从未启用。
2. 询问或查看加密镜像复制页面完整截图，解决杭州地域无法选择。阿里云文档说明同地域需要选择“加密复制”；选择 ECS 服务密钥 `alias/acs/ecs`。不要替用户选择异地，更不要直接重置云盘。
3. 换盘之前确认原始镜像是否在数据库停止时制作；尚无这项确认。若要创建一致镜像，先经用户同意停止项目服务和 PostgreSQL，确认所有写入和连接停止，再创建镜像；记录截图/镜像 ID、校验备份与密钥、确认 KMS 和费用。更换系统盘是高风险云端操作，需用户明确批准。操作后检查新盘实际“已加密”、SSH、三个容器、管理端及恢复条件，再讨论是否删除旧未加密镜像和快照。
4. 继续用户要求的客户端构建与头像实机测试。当前移动端正式包相关配置没有经核实的备案号、没有发现正式签名库；不要伪造备案号或把调试签名当正式签名。用户目前只需要内部测试时，可先使用上面的调试 APK。
5. 如需定期备份或云盘策略，先按用户的实际需要和选择执行；不要擅自开启定时任务、自动删除备份或改变云资源付费配置。

## 参考文件

- `docs/deployment.md`：备份、恢复、迁移顺序、回滚与密钥轮换。
- `docs/data-encryption-plan.md`：字段范围、密钥与索引设计、迁移和已知边界。
- `database/scripts/audit-sensitive-storage.sql`：只读数据库状态审计；不能证明底层磁盘加密或密文全部可解密。
- `scripts/backup-postgres-encrypted.sh`、`scripts/backup-container-postgres-encrypted.sh` 和 `scripts/test-encrypted-backup.sh`：加密备份脚本与测试。

## 2026-12-20 架构修复进展（接续记录）

本次按 `docs/architecture-review-2026-12-20.md` 完成了本地代码修复，未操作生产服务器、云资源或生产数据库：

- Java：引入 `common.error.ApiException` 与统一 HTTP 映射，移除 Service/Repository 的 Spring Web 异常依赖；Event/Profile/Todo/Auth/Admin/Platform/Attachment/Avatar/RealName/System 接口改为类型化 record；拆分 `ObjectStore`、`RealNameSupport`，解除 auth↔attachment 循环；拆分事件重复规则领域对象、附件上传/预览/绑定/清理和头像/附件清理共享逻辑；合并 admin/platform 管理与审计写入；集中路由策略、登录限流与清理任务；用户令牌版本改存 `user_token_versions`/`admin_token_versions`；批次幂等 SQL 移入 Mapper/Repository；保留期清理只处理运维临时记录。
- Python：快速录入拆为路由、schema、文档提取、prompt、服务层；令牌/版本/就绪查询移入 repositories；删除未使用 ORM 模型；服务层不再抛 HTTPException。
- 管理端与移动端：按各自完整审查报告完成分层/低耦合/可读性修复；移动端新增原生桥接契约、架构边界测试、统一 API/存储/规则模块，AppContent 拆分，样式 token 部分迁移。
- 数据库：新增迁移 `20261224_architecture_hardening.sql` 和 `schema_migrations` 台账；本地 PostgreSQL 18 验证了“旧基线 + 迁移”与“新基线”结构一致、令牌版本回填、清理队列索引和角色授权。`schema.sql` 已同步，但**真实服务器尚未执行该迁移**。
- 验证（本地）：Java Maven 离线测试 151 项（7 项需外部环境跳过）通过；Python unittest 25 项通过；Admin `npm run verify` 通过；Mobile `npm run verify` 类型检查与 47 个测试通过；根 `npm run check:rules` 通过。需要 Docker/真机/真实第三方服务的验证仍未完成。
- 仍待处理或需用户决策：杭州 ECS 系统盘加密/镜像换盘流程（见上文及 `docs/deployment.md`）；移动端真机通知/任务条/组件/更新/实名/地图同意；正式 APK 的备案号与正式签名；`admin_audits` 历史表保留策略；`user_phone_fragments` 搜索粒度与存储取舍；生产迁移执行与备份。不要把本地测试结果当作生产上线验收。

## 第二轮收口（2026-12-20 深夜）

- 移动端 `AppContent.tsx` 从 625 行降到约 336 行：新增 `app/useAppSession.ts`、`app/useAccountDeletion.ts`、`app/useTokenState.ts`、`features/calendar/useCalendarSearch.ts`；`AppContent` 不再从控制器解构整包字段。
- `app/useUserData.ts` 只保留分页加载与前台刷新；提醒、桌面组件、系统日历清理分别移入 `features/calendar/useReminderSync.ts`、`features/widget/useWidgetSync.ts`、`features/calendar/useSystemCalendar.ts`。
- `shared/styles/appStyles.ts` 拆分到 `baseStyles.ts/calendarStyles.ts/todoStyles.ts/profileStyles.ts/formStyles.ts`，所有组件颜色（包括 JSX 属性、MapPicker WebView 内联样式和 iOS 组件）统一引用 `theme.ts` 中的 token；不再有散落的 hex 颜色。
- `native/taskbar/TaskBarOverlayService.kt` 从 2479 行降到约 2214 行：场景/UsageStats 查询拆到 `TaskBarSceneTracker.kt`，绘制辅助拆到 `TaskBarDrawing.kt`，通知/卡片格式化拆到 `TaskBarFormatters.kt`。已把 `native/taskbar/*.kt` 复制到本地生成的 Android 工程源目录后用 Gradle `:app:compileDebugKotlin --offline --no-daemon` 编译通过；这不等同于真机行为验证。
- 本轮验证：Mobile `npm run verify`（类型检查 + 47 tests）、根 `npm run check:rules`、Android Kotlin 编译通过；Java/Python/Admin 上一轮验证保持不变，最终复查：Java 151 项（7 项跳过）、Python 25 项、Admin verify、Mobile 47 项、根 check:rules（扫描 172 个文件）均通过。
- 仍需注意：`useEventController`/`useTodoController`/`useProfileController` 仍向各自表单组件暴露字段 setter（这是表单绑定的局部接口，但还不是严格的 `{state, actions}` 分组）；`TaskBarOverlayService` 仍保留悬浮窗/通知构建的编排代码；正式 APK、真机、生产迁移、ECS 加密、历史表/手机号片段策略仍需用户或真实环境决策。
