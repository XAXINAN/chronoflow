# 全量审查记录

开始时间：2026-12-10 17:20（北京时间）。本记录覆盖当前工作区，包括已有的未提交修改；用户要求先完成全量审查，再集中修复。本记录不代表生产环境已验证。

## 覆盖清单

| 范围 | 当前清点 | 状态 |
| --- | --- | --- |
| Java 后端 | 132 个 Java 源文件，114 处路由映射 | 已阅读认证过滤器、安全配置、短信验证码、个人资料和租户加入、管理员服务、租户/平台控制器、租户权限与成员访问链路及部分人员/组织 mapper，以及部门账号操作、角色交接、申领、登录、导入、恢复、解绑、个人密码、层级、组织注销、反馈、审计和组织内容相关服务与部分 mapper；其余逐文件、调用链、权限和事务审查未完成 |
| Python 后端 | 26 个 Python 源文件 | 应用源码已逐文件阅读；依赖、测试、跨服务和运行时行为审查未完成 |
| Admin 前端 | 41 个 TypeScript / TSX 源文件 | 已阅读会话入口、平台/租户/部门工作台、组织树与成员、人员列表和导入、申请审核、平台账号、管理员、平台审计、部门审计、组织反馈、组织内容、批量导入和平台恢复部分代码；其余逐文件、权限及异步状态审查未完成 |
| Mobile 前端 | 56 个 TypeScript / TSX 源文件 | 已阅读登录、令牌存储、聊天会话与流、个人数据加载、组织日历、部门账号申领、解绑、租户加入、个人密码、日程提醒、待办、统计、更新、地图与地点搜索部分代码；其余逐文件、会话及设备边界审查未完成 |
| 数据库、基础设施、文档、构建脚本和测试 | 以工作区文件为准 | 已静态对比部门迁移与新库结构、检查部分外键，阅读杭州和本地 Compose、Nginx 及环境示例；数据库升级、实际部署和其余文档脚本测试审查未完成 |

文件数量不包括依赖、构建产物及 Android 生成目录，不等于审查完成数量。测试结果和已知验证缺口见[工作交接](handoff.md)。

## 问题与验证缺口

此前已知的未验证事项和生产依赖锁定风险见[工作交接](handoff.md)。本轮发现的新问题应记录触发条件、影响、文件位置和修复验证方式；在审查完成前不对产品代码追加修复。不得把搜索无结果、历史测试通过或清点文件视为全量审查证据。

### 已确认

1. **工具原始 Cookie 字符串未脱敏。** `app/backend/python/app/services/agent_audit.py` 的结构化 `cookie` 字段会遮盖，但对 `Cookie: session=example-sensitive-cookie` 这样的普通文本不会遮盖。流式工具输入/输出及持久审计会调用该脱敏函数，工具返回此类内容时可能泄漏凭据。已用本地函数调用验证；修复后需覆盖普通字符串、多个 Cookie 和结构化内容，同时避免误伤普通文本。
2. **AI 会话列表及历史无分页或上限。** `app/backend/python/app/repositories/chat.py` 的 `list_nonempty()` 和 `history()` 都读取全部记录；每次发送消息也加载整个会话历史，即使历史已压缩。长会话或大量会话会增加数据库和应用内存压力。需设计兼容现有客户端的分页与只读取必要上下文，并用大数据量及重试测试验证。
3. **AI 异步路径执行同步数据库操作。** `app/backend/python/app/routers/chat.py` 的异步端点和 `agent/streaming.py` 在事件循环中直接调用同步 SQLAlchemy、锁及持久化，慢数据库操作可阻塞其他请求。需评估异步数据库或受控线程执行，并验证并发和锁生命周期。
4. **记忆压缩模型未使用配置的超时和重试参数。** `app/backend/python/app/services/chat_memory.py:memory_model()` 独立创建模型，未传入 `qwen_timeout_seconds` 和 `qwen_max_retries`；触发压缩时其实际超时策略可能与主模型不同。需统一配置及测试慢模型情形。
5. **Java 和 Python 容器默认以 root 运行。** `app/backend/python/Dockerfile` 与 `app/backend/java/Dockerfile` 的运行阶段未创建或切换低权限用户；如果进程被攻陷，会扩大容器内部文件与挂载资源的访问范围。修复前需核对 Python 的证书私钥挂载权限及两服务运行环境，避免盲目切换导致服务无法启动，并验证容器启动和健康检查。
6. **租户成员及申请列表在应用层过滤权限范围且不分页。** `tenant/service/TenantMembershipService.java:list()` 先读取整个租户的成员再按管理组织过滤；`requests()` 与 `TenantMembershipRepository.joinOut()` 会先逐条查询人员、组织和用户，之后才过滤管理范围，形成无界查询和 N+1 访问。大租户或大量申请时会增加延迟、数据库负载和进程内敏感数据暴露范围。修复时需把授权范围下推到查询、增加分页，并验证组织负责人和租户管理员可见数据不变。
7. **旧管理员列表接口无分页。** `admin/mapper/AdminMapper.java` 的 `admins()`、`users()` 全量查询，`AdminController` 仍暴露对应接口；数据增长时会增加内存和响应负载。当前 Admin 前端未发现调用这两个列表接口，但仍需核实外部兼容性后再决定移除或分页。
8. **部门高危操作在持锁事务中发送短信。** 例如 `department/service/DepartmentAccountActionService.java:request()` 在锁定组织、人员、账号并写入验证码后，同一事务中调用 `SmsDeliveryService.send()`；短信网络超时配置为 10 秒。外部服务慢时会延长数据库锁持有时间，短信发出后事务提交失败也可能导致用户收到无法使用的验证码。需设计提交与发送之间的可靠状态及失败补偿，并验证并发和短信异常；简单把调用移出事务不足以解决一致性。
9. **部门账号申领缺少调用者维度的整体速率限制。** `department/service/DepartmentClaimService.java:claim()` 仅对已找到的待申领账号记录错误次数；不存在的组织、人员或账号直接返回，跨多个目标的请求也没有该调用者/IP 的总量限制。已登录用户可持续探测大量目标并造成数据库查询及行锁压力。需结合用户与可信来源地址实施限流，保持错误信息一致，并测试跨目标与并发情形。
10. **部门批量导入遇到非冲突异常时可能部分成功但不返回结果。** `department/service/DepartmentImportService.java:importMembers()` 逐行调用独立事务的 `createAccount()`，仅将 409 转为行结果；若后续行因权限变化或其他异常失败，已提交的行保留，整个请求却报错，客户端无法判断哪些账号已创建。修复需明确批次原子性或部分成功协议与重试策略，并验证权限变更、数据库故障和重复导入；不能简单合并事务而破坏当前逐行结果语义。
11. **个人日程和待办列表无分页或结果上限。** `event/repository/EventRepository.java:list()` 与 `todo/repository/TodoRepository.java:list()` 返回用户全部符合条件的记录，移动端 `useUserData.ts` 每次加载和切回前台都并行拉取全部日程、待办。`CalendarScreen` 的月视图又对 42 天逐日扫描所有事件，其注释声称避免了该扫描，但实现并未做到。数据量增加会放大数据库、网络、客户端内存和计算消耗；需结合提醒及重复日程设计分页或增量同步、受限计算，不能只截断结果。
12. **个人日程备注无应用层长度上限。** `event/model/EventRequest.java` 的 `notes` 未限制长度，持久化字段为 `text`；大量请求或超长备注可增加存储和响应负载。需制定与客户端一致的限制，验证已有长数据的兼容处理；代理限制不能替代服务自身校验。
13. **头像临时对象可能在注销或完成后被重新上传并遗留。** `auth/service/AvatarService.java:complete()` 和 `ProfileService.java:deleteAccount()` 会立即将 staging key 加入清理队列；`AvatarCleanup` 删除对象后删除任务，但预签名 PUT URL 在到期前仍可使用。若删除后再次使用该 URL 上传，同一对象可能在清理记录已移除后重新出现；完成的意图随后会被删除且不再排队。需在授权过期后安排最终清理并覆盖账号注销、重复上传及清理重试竞态。
14. **头像解码的峰值内存缺少与服务容量的约束。** `auth/service/AvatarImage.java` 允许 4000 万像素，并同时保留原图和同尺寸 ARGB 副本，单次处理可能使用数百 MB；并发上传会进一步放大，代码中未见并发限制。需结合实际 JVM 内存上限设置像素与并发预算，验证压缩小但尺寸大的图片及正常头像。
15. **实名认证在持有用户行锁时等待外部服务。** `auth/service/RealNameService.java` 的 `start()` 和 `result()` 在 `@Transactional` 方法中锁定用户后调用云认证接口，外部连接和读取均配置 10 秒超时。服务慢时可阻塞该用户的其他写入；成功调用后数据库提交失败也需考虑外部认证状态一致性。应设计安全的状态流转并测试并发与失败补偿。
16. **管理端“移出组织”确认框未渲染。** `frontend/admin/src/features/organizations/useOrganizationMembers.tsx` 返回 `confirmNode` 并在移出操作等待确认，但 `Organizations.tsx:OrganizationMembers` 没有接收或渲染该节点。点击移出后用户看不到确认框，操作无法完成。修复后需实际验证确认、取消及切换组织时的行为。
17. **管理端人员列表和详情存在旧响应覆盖。** `frontend/admin/src/features/persons/usePersons.tsx` 的 `reload()` 和 `openPerson()` 未校验请求序号或取消过期请求。快速切换筛选、分页或连续打开不同人员时，较早请求可能后返回并覆盖最新结果，使列表或详情与用户当前选择不一致。需为列表和详情分别处理并发及卸载，并验证乱序响应。
18. **管理端租户详情及审核列表存在类似的请求竞态。** `frontend/admin/src/features/tenants/usePlatformTenants.tsx:open()` 的租户详情请求没有序号校验，租户名称按钮也未因 `busy` 禁用，连续点击时较旧响应可能覆盖后选租户；详情弹窗的表单状态未按租户重置，可能让用户在错误的租户上下文继续操作。`features/requests/useRequests.tsx:reload()` 也未防止旧状态筛选的响应覆盖新状态。需分别测试乱序、关闭弹窗及切换筛选，再处理状态隔离。
19. **删除部门的确认说明与服务端行为不一致。** `frontend/admin/src/features/departments/DepartmentTreeActions.tsx` 提示仍有成员归属时服务端会拒绝删除；`department/service/DepartmentTreeService.java:delete()` 只检查下级部门，随后直接撤销该部门账号并删除部门。操作者可能误以为仍有成员时删除不会生效。需明确产品规则并统一前后端，验证带成员和下级部门的删除，不可只改文案而忽略预期行为。
20. **移动端组织日历逐页拉取全部历史，且过期刷新不会及时停止。** `frontend/mobile/src/features/organizations/useOrganizationCalendar.ts:refresh()` 循环请求所有分页并累积到内存，每次进入前台还会刷新；会话或刷新代次变化后，只在所有分页完成时丢弃结果，已有循环仍继续发请求。组织内容增多时可能造成长时间加载、内存及网络负担，账号切换后也会继续执行无用请求。需结合日历时间范围设计受限加载及取消，并测试多页、切换账号和前后台切换。
21. **Android 更新服务重复启动可能无法正常停止。** `frontend/mobile/native/update/UpdateService.java:onStartCommand()` 在 `running` 时直接返回，但首次下载线程最终调用的是较早的 `stopSelf(startId)`；若随后收到新的启动请求，Android 服务的最新 startId 已变化，较早的 stopSelf 可能无法停止服务。需在设备或受控 Android 测试中重现重复启动、暂停和完成，并确保前台通知与服务生命周期正确结束。
22. **实名认证网页允许跳转至任意 HTTPS 域名。** `frontend/mobile/src/features/profile/RealNameDialogs.tsx` 调用 `secureRealNameUrl()` 只检查 HTTPS 和 URL 格式，没有限定认证服务商域名；当前认证页面或其重定向可以在应用的认证界面打开其他 HTTPS 站点。需先核实阿里云认证及回跳实际使用的域名和跳转链，再实施最小域名范围并验证真实流程，避免阻断认证。
23. **地图缺配置时向普通用户展示内部文件配置说明。** `frontend/mobile/src/shared/components/MapPicker.tsx` 在缺少地图 Key 时显示 `mobile/.env` 的开发配置提示；正式用户无法按此处理。修复时应提供可理解的不可用提示，并在发布检查和开发文档中保留配置诊断。
24. **旧租户关系表缺少数据库层面的跨租户一致性约束。** `database/schema.sql` 中 `organization_memberships` 和 `join_requests` 的租户、组织、人员外键分别指向各表 ID，没有像新部门表一样使用 `(tenant_id, id)` 复合外键保证关联属于同一租户。正常服务路径仍需逐项验证，但错误脚本、并发缺陷或其他写入者可能写入跨租户关系，增加越界风险。修复前需在隔离副本扫描历史数据，设计清理、增量迁移与回滚，并测试数据库拒绝跨租户写入。
25. **AI 容器可读取整套证书目录。** `infra/hangzhou/compose.yaml` 将宿主机整个 `/etc/letsencrypt` 只读挂载到 Python 容器，进程同时默认以 root 运行（问题 5）。这可能暴露该目录下其他站点私钥；只读不限制读取。需缩小证书暴露范围或调整内部 TLS 终止方式，并验证证书续期、私钥权限及 Nginx 上游证书校验。
26. **AI 流式空闲超时与模型等待时间边界冲突。** `infra/hangzhou/nginx.conf` 的 AI `proxy_read_timeout` 为 120 秒，Python 主模型默认单次超时也为 120 秒并允许重试，而流式生成在模型迟迟不发事件时没有心跳。慢请求可能先被代理断开，客户端看到中断而服务端继续处理。需统一端到端超时预算及流式心跳/取消策略，并在慢上游和客户端断连场景验证。
27. **Python 生产依赖及基础镜像未固定到可复现内容。** `app/backend/python/requirements.txt` 含版本范围且未锁定传递依赖与哈希，Dockerfile 直接从镜像源解析；Java、Python 和 PostgreSQL 基础镜像使用可变标签。不同时间构建可能产生不同依赖或镜像内容。需在目标 Python/架构的干净环境生成并验证依赖锁及哈希，并建立镜像摘要更新流程；不能把现有开发环境的包列表直接当作生产锁。
28. **服务镜像标签与源码版本缺少自动关联。** `infra/hangzhou/compose.yaml` 将构建结果固定标为 `chronoflow-ai:2.0.0` 和 `chronoflow-business:0.5.1`；重新构建后同一标签可能指向不同代码，增加部署核对和回滚难度。需在发布流程记录不可变镜像摘要与源码版本，验证回滚引用，不应仅依赖标签。
29. **批量完成待办的失败结果没有明确提示。** `frontend/mobile/src/features/todos/useTodoController.ts:confirmBulkCompleteTodos()` 收集失败 ID 并保留选中，但没有告知用户失败数量；列表刷新失败也被忽略，404 被当作成功。网络或权限异常时用户可能误以为批量操作已完成。需区分已完成、已不存在和未处理，明确反馈并验证部分失败与刷新失败。
30. **租户人员 CSV 导入静默截断姓名和编号。** `tenant/service/TenantPersonService.java:cell()` 将超长字段直接截断后继续分析和提交，可能把不同人员的编号变成同一个值或导入错误姓名。需拒绝超长行并返回行级原因，验证预览与提交一致及既有数据兼容。
31. **租户人员 CSV 导入对同名组织静默选择第一项。** `TenantPersonService.analyzeImport()` 将组织名称映射到列表，却总是使用 `matches.getFirst()`；旧租户的正常组织创建服务会检查同名，但数据库没有唯一约束，历史数据或其他写入路径仍可能产生同名组织，导致人员被分配到错误组织。需先检查数据并明确消歧规则（例如稳定标识或完整路径），验证预览和提交一致。
32. **租户人员列表表面分页，实际读取全部 ID。** `TenantPersonService.list()` 先调用 `repository.listIds()` 获取所有匹配人员，再在 Java 内 `skip/limit` 并对每行查询详情；数据量增大时页面大小不能限制数据库返回量或应用内存。需把授权条件、计数和分页下推数据库，并检查结果稳定性与 N+1 查询。
33. **租户停用与组织修改之间存在授权检查竞态。** `tenant/service/TenantOrganizationService.java` 的创建、修改和状态变更先检查租户状态与权限，随后 `lockTenant()` 才锁定租户；该锁查询不检查停用状态，锁后也未重新验证。如果平台管理员在检查后、加锁前停用租户，该事务等待后仍可能修改已停用租户。需在锁后重新读取并验证状态与授权，并用并发集成测试覆盖；同时检查其他先检查后加锁的租户写入路径。
34. **平台租户列表无分页并逐租户查询统计。** `platform/repository/PlatformTenantRepository.java:tenants()` 读取全部租户，`tenantRow()` 再为每个租户分别查询人员数、组织数和管理员；租户增长时产生 1+3N 查询和无界结果。需设计分页与聚合查询，并同步调整前端搜索和统计语义。
35. **租户管理员与人员记录通过可预测编号隐式关联。** `platform/repository/PlatformTenantRepository.java:ensureTenantAdminPerson()` 以 `admin-<管理员ID>` 查找已有人员；若该编号已被普通人员使用，会复用该记录并授予租户管理员人员角色。数据库没有独立的管理员到人员显式关联约束，存在身份混淆风险。需检查历史数据、保留编号规则或建立显式关联，并验证已有绑定人员和迁移兼容性。
36. **取消实名认证后姓名、证件号和设备信息仍留在页面状态。** `frontend/mobile/src/features/profile/RealNameDialogs.tsx` 的取消和系统返回仅关闭弹窗；`useProfileController.ts` 中的敏感字段直到再次启动认证、成功提交或整个会话重建才清空。需在取消和关闭时清除敏感状态，并验证失败重试和账号切换，避免破坏有意保留的错误提示。
37. **头像选择在客户端检查大小前读取完整文件。** `frontend/mobile/src/features/profile/avatar.ts` 为获取大小先将 URI 整体读为 Blob，上传时再次读取；服务端大小限制发生在第一次读取之后。用户选择很大图片时可能导致设备内存压力。需结合平台可用的文件元信息、裁剪结果和大小上限减少内存峰值，并验证大小未知与常见格式。
38. **SMTP 的 STARTTLS 仅启用但未强制。** `auth/service/EmailDeliveryService.java:sendSmtp()` 设置 `mail.smtp.starttls.enable`，未设置 `mail.smtp.starttls.required`；在使用 SMTP 且对端未提供 STARTTLS 时，连接可能退回明文，暴露验证码及邮件凭据。需明确生产 SMTP TLS 策略并验证不支持 TLS 的服务被拒绝，同时兼容已配置的邮件服务。
39. **验证码发送失败后仍占用发送冷却。** `auth/service/AuthService.java` 的登录、邮箱和手机号变更请求先调用 `VerificationChallengeService.issue()` 提交验证码与限流记录，再调用短信或邮件服务。供应商发送失败时用户未收到验证码，但下一次请求仍会命中 60 秒冷却；不能简单删除记录而允许并发绕过限流。需设计发送状态与安全重试，覆盖供应商超时和并发。
40. **移动端启动和隐私授权恢复仍把所有 403 当作会话失效。** `frontend/mobile/src/app/AppContent.tsx` 的启动恢复和 `acceptPrivacyConsent()` 捕获 `load()` 错误时，只按状态码将 401/403 都删除本地令牌；而请求层已区分普通权限不足和账号停用。若加载中的任一接口返回普通 403，会误清理会话。需统一使用认证失效判断，并覆盖启动、隐私授权恢复、普通 403 和停用账号。
41. **移动端文档对签名冲突原因的描述过于确定。** `docs/mobile-release.md` 和 `docs/development.md` 将 `INSTALL_FAILED_UPDATE_INCOMPATIBLE` 直接归因于设备上的 debug 包，并建议卸载；不同 release 签名也会产生该错误，卸载会删除本地数据。需改为核对包名和签名、确认数据备份及升级方案后再选择操作，避免误导。
42. **管理端 README 目录说明已过期。** `app/frontend/admin/README.md` 指向 `src/views` 等目录，但当前实际结构为 `src/app`、`src/features` 和 `src/shared`。需按实际职责更新，并检查各模块 README 和架构文档的引用。
43. **当前远端源码范围与模块 README 的文档链接不完整。** 已推送内容不含根目录 `docs/`，但各模块 README 指向该目录；目前这些链接在远端不可用，完整部署和开发文档也只在本地。需在最终交付时按用户指定推送范围核对，并明确如何让远端读者取得对应版本的文档。
44. **存在可核实的未使用辅助实现和历史注释。** 工作区搜索显示 `python/app/agent/provider.py:model_text()` 无调用，记忆处理另有相近的 `extract_model_text()`；`mobile/src/shared/styles/theme.ts` 的 `green` 兼容导出也无源码引用，`SoftwareUpdate.tsx` 保留一次历史重建过程的长注释。需在统一修复时确认没有外部调用后清理，保留实际有兼容用途的旧令牌、接口和数据迁移逻辑，不按名称盲目删除。
45. **Java 参数类型错误统一提示为日期时间错误。** `web/ApiErrorHandler.java:parameterType()` 对所有 `MethodArgumentTypeMismatchException` 返回 `datetime_parsing`；例如分页参数不是数字时也会提示输入有效日期时间，阻碍调用方定位问题。需依据参数类型给出准确且不包含原始敏感输入的错误，并覆盖数字、日期和路径参数。
46. **Python PostgreSQL 关键回归未纳入自动化后端检查。** `.github/workflows/backend.yml` 的 Python job 只运行 `unittest discover`，其主要测试使用 SQLite；`tests/check_postgres_chat.py` 中的 PostgreSQL 会话锁、连接中断和受限角色路径不会由该命令执行。应在隔离数据库上增加自动化验证，并确保测试角色、清理及资源消耗可控；当前工作区该工作流尚未推送。
47. **数据库测试脚本的本地地址校验可被 `PGHOSTADDR` 环境变量绕过。** `python/tests/check_postgres_chat.py` 和 `java/scripts/smoke-auth-todos.py` 校验 URL 主机为回环地址，但未清理或约束 libpq 的 `PGHOSTADDR`。已用 `PGHOSTADDR=127.0.0.2` 和 URL 中 `127.0.0.1` 的本地连接失败测试确认驱动实际尝试前者；若环境变量指向其他地址，脚本可能连接非预期数据库。需显式约束底层连接地址并测试两个脚本及子进程，不能只检查 URL 字符串。
48. **AI 授权脚本未拒绝允许列表序列上的额外 UPDATE 权限。** `database/scripts/provision-ai-role.sql` 只对不在三个 AI 序列列表中的序列检查 `USAGE`、`SELECT`、`UPDATE`；若既有角色或 PUBLIC 对允许列表序列已有 `UPDATE`，脚本仍会通过，而该权限可用于修改序列值。需对允许序列也校验不必要权限，并在隔离 PostgreSQL 中验证已有额外授权会回滚；同时核查对象所有权及其他 schema 的权限边界。
49. **本地日程提醒最多预排 60 次，长期不打开应用会耗尽。** `mobile/src/features/calendar/reminders.ts` 全局只保留最近 60 个提醒，`useUserData.ts` 在加载和回到前台时同步；目前未发现后台补充排程。重复日程或密集日程用完预排额度后，用户长期不打开应用将收不到后续提醒。需结合 Android/iOS 调度限制设计可靠补充机制或明确产品约束，并在设备上验证长期、重启和权限变更场景；不能简单放宽数量而忽视系统限制。
50. **日程紧急程度统计不会随时间流逝更新。** `mobile/src/features/statistics/StatisticsScreen.tsx` 仅在 `events` 引用变化时重新计算基于当前时间的统计；用户持续停留在页面时，日程跨过紧急程度边界或开始后，统计数字仍保持旧值。需按页面可见性和时间边界刷新，并测试跨边界、前后台切换及重复日程。
51. **更新弹窗可能将旧安装包显示为新版本并尝试安装。** `useAppUpdateController.ts:checkAppUpdate()` 同时读取最新版本信息和上次下载状态，但没有校验状态的哈希、URL 或大小是否属于该版本；`SoftwareUpdate.tsx` 仅凭 `state === 'complete'` 显示“立即安装”，原生 `UpdateModule.install()` 也只校验本地保存的旧哈希。若下载完成后服务端发布了更新版本，用户再次检查更新时会看到新版本号却打开旧包。应在展示和安装边界绑定版本元数据，测试版本更替、暂停续传和应用重启。
52. **平台审计筛选存在请求乱序和错误状态残留。** `admin/src/features/audit/useAudit.ts` 随筛选条件和页码变化发起请求，但未阻止较早响应覆盖较新结果；请求成功也不会清除先前的错误。快速切换动作筛选可能让表头筛选与展示的审计记录不一致，失败后恢复仍显示旧错误。需处理取消或请求代次，并测试乱序、失败后恢复和卸载。
53. **平台部门审计切换组织时可能显示上一组织的数据；其他分页列表也有请求乱序风险。** 平台审计页复用 `DepartmentAudit.tsx` 并改变 `path`，但旧请求和加载更多请求未失效，较晚返回时可覆盖或追加到新组织列表。`OrganizationFeedback.tsx` 和 `OrganizationContent.tsx` 的现有部门工作台调用按租户设置了 React `key`，因此切换租户会卸载旧实例，不能据此认定当前界面跨租户显示；但同一实例内的刷新、分页仍需检查乱序。修复需隔离审计组织上下文，并测试切换组织、重复刷新及分页。
54. **生产 Compose 的 Java 应用直接使用数据库初始化超级用户。** `infra/hangzhou/compose.yaml` 将 PostgreSQL 的 `POSTGRES_USER` 和 Java 数据源用户名都设为 `chronoflow_mobile`；官方 PostgreSQL 镜像以该初始化用户创建超级用户。因此业务进程持有数据库管理权限，应用被攻陷或误执行 SQL 的影响范围过大。应设计独立的迁移/管理角色及仅具业务所需权限的运行角色，并在隔离数据库验证初始化、升级、业务查询和权限拒绝；已有数据库的用户和授权需要迁移方案。
55. **停用后重新启用账号可能恢复停用前的有效令牌。** 用户及管理员过滤器每次检查当前 `disabled` 和令牌撤销记录，但 `PlatformAccountService.changeStatus()` 与 `PlatformTenantService` 的账号及租户状态修改仅更新状态和审计，未使既有令牌失效。若停用期间令牌尚未过期，重新启用后原令牌又可能可用；Python 用户认证同样按当前状态判断。需明确恢复策略，考虑账号级令牌版本或失效时间及新旧令牌兼容，并覆盖 Java、Python、管理员、租户停用和恢复的集成测试。
56. **现有 Python 测试未真正验证 Java 签发令牌的互操作。** `python/tests/test_ai_service.py:test_java_user_token_and_conversation_isolation` 所用令牌由同文件的 PyJWT 辅助方法生成，并未调用 Java 签发逻辑；它验证声明格式与 Python 路径，不能证明两种实现、签名配置、时间边界及撤销行为端到端一致。应在隔离环境取得 Java 实际签发的令牌，交给 Python 验证，并覆盖注销、类型、过期与状态变化。
57. **注销后组织反馈仍可通过部门账号关联到工号。** `organization_feedback.author_user_id` 在用户删除时置空，但 `account_id` 保留并关联部门人员；`OrganizationFeedbackMapper.list()` 继续返回该人员的工号和反馈内容。现有产品文档将数据保留策略列为待确定，尚不能判断是否符合预期的组织记录保留规则。需先明确反馈、审计等组织数据的保留与删除策略及用户告知，再实现相应处理并验证解绑、注销和组织管理员可见范围；不能将置空用户 ID 当作完全匿名化。
58. **待办地图入口绕过应用内的地图服务告知与同意流程。** `mobile/src/app/AppContent.tsx` 的日程地图通过 `useMap()` 检查已保存同意并展示说明，而待办地点按钮直接设置 `todoMapOpen`；`MapPicker` 随即加载高德脚本并请求定位权限。用户首次从待办进入时可能未看到应用内第三方数据处理说明。需统一所有地图和搜索入口的同意检查、取消及撤回行为，并测试首次进入、拒绝和再次进入；系统定位权限提示不能替代应用内服务说明。
59. **更换手机号或重置个人密码后已有令牌仍然有效。** `AuthService.verifyPhoneChange()` 和 `PersonalPasswordService.setPassword()` 更新凭据，但未撤销既有用户令牌。若这些操作被用于账号找回或发现凭据泄露，其他设备持有的未过期令牌仍可访问个人及部门管理接口。需明确是否保留当前会话、如何使其他会话失效，并与第 55 项统一设计和验证 Java、Python 的令牌策略。
60. **前端 CI 与本地规则检查的扫描范围不一致。** 根 `package.json` 的 `check:rules` 包含 `mobile/plugins`，`.github/workflows/frontend.yml` 则只扫描两个 `src` 目录；直接修改 Expo 原生配置插件可绕过 CI 中同名规则。应让 CI 调用同一入口或明确保持扫描范围一致，并验证插件违规时检查失败；当前工作流尚未推送。
61. **旧租户人员和申请列表与后续操作对跨管理范围人员的授权规则不一致。** `TenantPersonMapper.listIds()` 允许管理范围内存在任一组织归属的人员出现在列表；`TenantPersonService.requirePerson()` 则在人员还属于范围外组织时拒绝其详情和编辑。`TenantMembershipService.requests()` 同样展示至少有一个范围内组织的申请，而审核要求申请人的所有组织都在范围内。结果是管理员可看到部分人员或申请，却无法打开详情或审核。需明确跨组织人员的可见和修改规则，并统一列表、详情、导出及审核操作，同时测试部分范围和无归属人员。
62. **已登录用户同意新政策版本后，服务端同意记录可能仍是旧版本。** `AppContent.acceptPrivacyConsent()` 在本地保存版本后直接恢复既有令牌并加载资料，没有向服务端提交此次同意；`AuthService.verify()` 仅在短信登录时更新服务端的版本及时间。因此用户升级后重新同意、但未重新登录时，本地与服务端记录可能不一致。需设计带身份认证的同意记录更新和明确版本契约，测试旧版本升级、网络失败、重试和多设备。
63. **部门接口的 HTTP 契约与持久化类型耦合。** `OrganizationNotificationController` 直接注入 MyBatis mapper 并返回其记录类型；部门审计、内容和反馈控制器也直接暴露 mapper 的记录类型。数据库查询字段或命名调整可能无意改变对外 JSON，通知的授权及业务规则也散落在控制器和 SQL 中。需按实际边界提取稳定的响应类型和必要服务逻辑，并用接口契约测试保证字段及授权兼容，避免为简单查询机械增加无意义层次。
64. **组织关键操作的站内通知在当前前端没有消费入口。** 服务端在主管理员交接和组织注销等场景写入 `organization_notifications`，并提供列表及标记已读接口；对当前 Admin 和 Mobile 源码的引用搜索未发现调用这些接口。因而现有前端用户无法通过应用查看这类通知，尽管 API 文档描述会发送站内通知。需核实产品入口后补齐展示、分页和已读流程，覆盖组织注销后仍可阅读及账号切换；不能仅以数据库插入成功证明用户收到通知。
65. **Android 更新插件注册失败时可能静默生成缺少更新模块的安装包。** `mobile/plugins/withChronoflowUpdater.cjs` 通过固定字符串替换 `MainApplication` 注册原生包；若 Expo 模板变更导致目标字符串不存在，替换不会报错，预构建仍可继续。现有 `expo-plugins.test.mjs` 只验证插件解析和签名插件清单行为，未验证更新模块注册。应在目标模板不匹配时明确失败，并测试幂等注册及不匹配情形；最终仍需设备验证，不必为此立即构建 APK。
66. **连续替换确认弹窗时输入可能沿用上一项操作。** `admin/src/shared/components/confirm.tsx` 的 `confirm()` 允许在已有弹窗未决时替换选项，但 `ConfirmModal` 的原因和确认文字保存在同一组件实例中，未随选项重置。快速触发另一项确认时，前一次输入可能仍显示并满足新弹窗的条件。需让每次确认拥有独立状态，并测试连续触发、取消、组件卸载和键盘焦点。
67. **管理端会话期间账号被停用后不会统一退出。** `useAdminSession` 只注册全局 401 处理，而 Java 的用户或管理员停用以及所属租户停用返回 403；启动加载时会处理 403，已进入工作台后则只显示各请求的错误，用户可能一直留在不可操作的会话中。需提供可区分认证状态失效与普通权限不足的稳定错误契约，并测试账号停用、租户停用、普通 403 及账号切换；不能笼统把所有 403 当作退出信号。
68. **重复日程结束日期可早于开始日期。** `EventService.recurrence()` 只验证日期字符串可解析，并未与 `EventRequest.start_at` 对照；移动端 `nextOccurrence()` 则会将超过结束日期的首次发生直接排除。通过 API 提交这种规则会创建成功但在日历和提醒中找不到该日程。修复需明确日期所在时区后在服务端及界面一致校验，并测试跨时区与历史异常数据。
69. **日程跳过日期缺少范围和数量约束，规则修改后仍保留旧跳过项。** `EventService.skip()` 接受任意有效日期并把所有跳过项作为一个 JSON 数组反复读取、排序和写回；`EventRepository.update()` 修改开始时间或重复规则时不处理原数组。长期或大量请求会增加单条记录和读写开销，规则变更后旧日期可能意外隐藏新规则中的发生项。需明确规则变更的保留语义、限制或规范化跳过记录，并测试并发、非发生日期和已有数据迁移。
70. **生产 AI 的 MCP 地址允许明文 HTTP，缺少明确的信任边界。** `python/app/agent/configuration.py:load_backend_mcp_servers()` 对所有环境均接受 HTTP 和 HTTPS，并把地址交给工具客户端；模型调用工具时参数和结果可能包含用户信息。配置由服务端运维控制，并非用户可直接传入，但若生产配置为跨主机明文地址，数据会缺少传输加密。需定义生产 HTTPS 或受控内部网络例外、配置校验和文档，并覆盖开发和生产配置测试。
71. **头像处理及清理在数据库事务中等待对象存储。** `AvatarService.complete()` 锁住上传任务和用户头像后执行对象元数据查询、下载、图片处理及上传；`AvatarCleanup.clean()` 在事务中锁定待清理记录后逐个调用对象删除。对象存储缓慢会延长数据库锁与连接占用；回滚后删除新对象失败目前只记录日志，缺少持久补偿。需设计状态机、受控超时和可重试清理，测试对象存储超时、进程中断、并发更新与事务回滚。
72. **头像操作可能用旧资料覆盖已刷新的其他字段。** `mobile/src/features/profile/useProfileController.ts` 在异步上传或移除完成后使用操作开始时捕获的 `account` 整体调用 `setAccount({...account, avatar_url: ...})`。若期间账号资料因实名认证或其他刷新更新，头像操作完成时可能把昵称、认证状态等字段恢复为旧值。需基于最新状态合并头像，并测试资料刷新与上传、移除响应乱序。
73. **移动端 CI 不验证发布所需的依赖补丁。** `mobile/package.json` 的 `postinstall` 运行 `patch-package`，并包含日期选择器 Android 布局及 Gradle 补丁；`.github/workflows/frontend.yml` 使用 `npm ci --ignore-scripts` 后只执行类型检查和 JS 测试，因此 CI 不会应用或验证该补丁。依赖变更导致补丁失效时，现有检查仍可能通过。需在受控依赖安装后显式验证补丁可应用，并在适当的 Android 发布验证环境检查生成结果；不要求在当前 WSL 中构建 APK。
74. **页面转场的前进静止位置与旧页面快照计算有误。** `mobile/src/shared/components/PageTransition.tsx` 初始 `progress` 为 0，但 forward 的当前页插值在 0 时为 `screenWidth`，静止层也应用该位移；变化时保存的 `latestChildren.current` 已在本次渲染更新，可能把新页面当作旧页面。该组件用于法律文本及实名认证弹窗，存在内容移出屏幕或过渡错误的风险。现有 `transition.test.mjs` 只检查导航方向，不覆盖组件位置；需增加组件级验证并在设备检查初始显示和快速切换。
75. **AI 流式生成缺少单次输出和工具事件的资源预算。** `ChatStreamingService.stream_message()` 持续累积所有回复片段、推理片段和工具调用 ID；工具参数先整体 JSON 序列化、脱敏并可写入审计，摘要截断发生在整体序列化之后。若上游模型或工具返回异常大的数据，可造成单次请求内存和数据库负载过高。需结合模型输出、工具输入输出与调用次数设置可配置边界，定义截断或终止语义，并测试超限、取消和租约释放。
76. **当前移动端不展示或完成组织待办。** `useOrganizationCalendar()` 拉取组织日程和待办，但仅将 `kind === 'event'` 转成日历事件；`OrganizationPage` 只显示设置与部门账号，`TodoScreen` 仅接收个人待办。当前移动端源码也没有调用组织待办完成接口。与 `docs/product.md` 所述及历史模拟器验收结果不一致，组织管理员发布的待办无法在当前界面使用。需恢复独立的组织待办展示及完成状态操作，验证个人/组织数据边界、权限失效和分页。

### 数据库审查进度

- 已对比 `schema.sql` 的部门扩展与 `20261209_department_accounts.sql`：两者 SQL 正文一致。此静态比较不能证明真实已有数据库可迁移；隔离副本升级、约束及回滚仍需验证。

### 接口审查进度

- 部门登录、角色交接、账号操作及恢复的控制器已对照服务方法检查输入约束和身份入口；该静态检查不代替真实短信和并发验证。持锁发送短信的问题统一记录于第 8 项。
- 搜索 Java 和 Python 的显式日志调用后，已检查认证、头像及 AI 错误日志主要记录方式；应用显式日志未发现直接打印验证码或令牌的调用。框架和第三方库的异常日志尚需通过受控异常测试验证，搜索结果不能证明运行时日志没有敏感数据。
- 已对照移动端 AI 流解析与服务端事件名：客户端限制单帧大小、设置空闲超时并在完成或异常时取消读取；这不替代第 75 项所需的服务端单次生成总量限制，也不证明真实网络中断及设备行为已验收。
- 已核对 Java Maven 依赖声明、服务配置和 Python 生产配置校验；Python 依赖与镜像可复现性缺口见第 27 项，数据库运行角色问题见第 54 项。未据此声称依赖漏洞扫描或生产配置验证已完成。
- 2026-12-10 审查阶段使用 Node v26.13.1 运行 Mobile `npm test`：14 个测试文件通过；随后 `npm run typecheck` 通过。测试没有覆盖第 74 项的转场组件位置，也不能替代 Android 设备或 APK 验证。
- 同日使用 Node v26.13.1 运行 Admin `npm run typecheck` 与 `npm test`：类型检查及 3 个测试文件通过；现有测试主要覆盖 API 取消、部门权限矩阵和组织树，不能证明页面确认、竞态或浏览器完整流程正常。
- 同日使用现有 Python 3.14 虚拟环境运行 `python -m unittest discover -s tests -v`：25 项通过，测试使用临时 SQLite 和模拟模型；PostgreSQL 专项、真实 Java 令牌和真实第三方模型仍未由该命令验证。依赖输出一条 Python 3.16 弃用提示，需随依赖更新评估。

### 清理范围核对

- 当前被忽略的目录包括依赖、Java 构建输出、Python 虚拟环境、管理端构建输出和移动端 Android 生成目录；其中可能包含用户已有 APK 或环境配置，不能按忽略状态批量删除。
- `scripts/check-rules.mjs` 与 `scripts/test-ai-db-role.sh` 被本地验证或 CI 引用；历史前端评审和修复记录被交接文档引用。是否保留或整合应以交付需要和可追溯性为依据，不能仅因文件名或历史时间删除。
- 验证码的安全随机生成在 `AuthService` 和多个部门服务中重复；可抽取为一个小的生成函数，但短信、邮箱、限流及事务补偿的业务语义应分别保留。Python 未使用文本辅助函数见第 44 项，需确认调用后清理。
- 用户要求关注 AI 查重率；本地没有指定可复现的检测工具或判定标准，不能声称某个检测率。修复阶段以消除真实重复、清晰命名和符合项目语义为目标，不通过无意义改写或混淆降低可维护性。

### 待确认

- `GET /events` 的可选 `start`/`end` 只筛选日程首次 `start_at`，不会按重复规则判断区间内的后续发生时间。现有移动端加载全部日程后自行展开重复规则，且集成测试验证首次时间筛选；需明确接口契约及其他客户端用途后再决定是否调整，避免误判为已确认缺陷。
- Java 未处理的异常由框架默认处理；需用隔离环境注入数据库和第三方异常，分别检查 HTTP 响应与服务日志是否包含参数或敏感内容，不能仅凭自定义异常处理器推断。
- 旧租户加入申请审核读取人员组织列表进行授权，但组织关系的读取与审核之间未见同一人员范围锁；需在隔离 PostgreSQL 中并发变更成员关系与审核，确认实际事务隔离和约束是否允许授权范围发生变化，不能仅凭静态代码断言越权。

## 本轮修复（2026-12-10 18:00 起）

本轮在既有审查基础上集中处理低风险、可自动化验证的重复实现与耦合问题。下列条目已修改并通过对应检查；未列出的条目状态不变。

### 已修复

- **验证码生成重复（见「清理范围核对」）**：六位数字验证码此前在 `AuthService`、`DepartmentLoginService`、`PersonalPasswordService`、`DepartmentRoleService`、`DepartmentRecoveryService`、`DepartmentAccountActionService`、`DepartmentUnbindService` 共 7 个服务中各自实现。现统一由 `common/security/VerificationCodes.java` 生成（单一 `SecureRandom`、固定补零 6 位），各服务保留开发/生产分支与发送逻辑。新增 `VerificationCodesTest`。
- **第 40 项**：移动端启动恢复、隐私授权恢复和重试此前把任意 403 都当作会话失效并删除本地令牌。现三处统一改用 `ApiError.isUnauthorized`（401，或账号停用的 403），普通权限不足的 403 保留会话并展示错误。分类器语义由 `mobile/tests/api-session.test.mjs` 覆盖，组件级行为仍需真机验证。
- **第 44 项（部分）**：删除 `python/app/agent/provider.py` 中与 `services/chat_memory.py:extract_model_text()` 重复且无调用的 `model_text()`；删除 `mobile/src/shared/styles/theme.ts` 中无引用的 `green` 兼容导出。`SoftwareUpdate.tsx` 的历史注释未处理。
- **第 45 项**：`ApiErrorHandler.parameterType()` 按目标参数类型返回 `int_parsing`、`datetime_parsing` 或 `bool_parsing` 及对应文案，`loc` 精确到参数名。新增 `ApiErrorHandlerTest`。
- **第 38 项**：SMTP 在启用 STARTTLS 时同时设置 `mail.smtp.starttls.required`，避免对端不支持时静默退回明文。未连接真实 SMTP 服务验证。
- **第 47 项**：`check_postgres_chat.py` 与 `smoke-auth-todos.py` 在启动时拒绝 `PGHOSTADDR`、`PGHOST`、`PGPORT`、`PGDATABASE`、`PGUSER`、`PGPASSWORD`、`PGSERVICE`、`PGSERVICEFILE`、`PGOPTIONS`、`PGCONNECT_TIMEOUT` 等可重定向 libpq 连接的环境变量。两个脚本本轮未在 PostgreSQL 上执行。
- **第 63 项（部分）**：新增 `OrganizationNotificationService`，由服务层承担分页校验与「通知不存在」语义；`OrganizationNotificationController` 不再直接注入 mapper。响应仍复用 mapper 记录类型，与部门审计控制器保持一致。审计、内容与反馈控制器尚未做同等拆分。
- **第 42 项**：重写 `app/frontend/admin/README.md`，按 `src/app`、`src/features`、`src/shared` 的实际结构描述职责。
- **文档结构**：历史评审资料移入 `docs/archive/`，与当前结论区分。

### 本轮验证

- Java：`./mvnw -o verify` 通过，75 项测试（含 Testcontainers PostgreSQL 迁移与业务集成）全部成功。
- Python：`.venv/bin/python -m unittest discover -s tests` 25 项通过。
- 移动端：`npm run verify` 通过（`tsc --noEmit` + 14 个测试文件）。
- 管理端：`npm run verify` 通过（类型检查、3 个测试文件、`vite build`）。
- 静态规则：`scripts/check-rules.mjs` 扫描 100 个文件通过。

以上仅覆盖本地可自动化的部分，不构成上线验收；真机、真实第三方服务、受控数据库权限矩阵与部署配置仍需按[工作交接](handoff.md)逐项验证。

## 修复结果（2026-12-10 20:10 复核）

第 1–76 项逐项处理结果。结论基于本轮实际改动与本地检查；标注「需环境/运维验证」表示代码与脚本已完成，但真机、真实第三方服务或生产执行仍需按[工作交接](handoff.md)验证。

| # | 状态 | 主要改动/证据 |
| --- | --- | --- |
| 1 | 已修复 | 工具审计遮盖 `Cookie:`/`Set-Cookie:` 纯文本，保留普通散文 |
| 2 | 已修复 | AI 会话列表与历史分页、上下文窗口，按请求 ID 定向重试 |
| 3 | 已修复 | 同步数据库工作改由线程池执行，租约生命周期不变 |
| 4 | 已修复 | 记忆模型使用统一超时与重试配置 |
| 5 | 已修复（需环境/运维验证） | 两个镜像固定 UID/GID 10001，构建与运行冒烟通过 |
| 6 | 已修复 | 成员与申请列表的授权、计数、分页下推 SQL，消除 N+1 |
| 7 | 已修复 | `/admin/admins`、`/admin/users` 增加 `{total,items}` 分页 |
| 8 | 已修复 | `sms_outbox` 两阶段发送：提交后发送、退避重试、永久失败补偿 |
| 9 | 已修复 | 申领按用户+IP 限流，未知目标同样计数 |
| 10 | 已修复 | 导入改为 `per_row` 协议，行级 committed/failed 与重试指引 |
| 11 | 已修复 | `/events`、`/todos` 支持 limit/offset 与 `X-*` 响应头，移动端翻页 |
| 12 | 已修复 | `notes` 上限 4000，超长返回字段级 422，历史数据可读 |
| 13 | 已修复 | 头像暂存删除延迟到预签名授权过期后 |
| 14 | 已修复 | 像素预算 20M 与并发预算 2，超限 413/429 |
| 15 | 已修复 | 实名认证状态机与预留租约，外部调用不在用户行锁内 |
| 16 | 已修复 | 组织成员移出确认框已渲染 |
| 17 | 已修复 | 人员列表与详情使用请求代次，卸载后丢弃响应 |
| 18 | 已修复 | 租户详情、表单按租户重置、申请筛选竞态 |
| 19 | 已修复 | 删除部门：仅允许无下级部门；撤销该部门账号；UI 与接口文档统一 |
| 20 | 已修复 | 组织日历按时间窗受限加载，可取消并校验代次 |
| 21 | 已修复（需环境/运维验证） | 更新服务生命周期重写，重复启动/暂停/完成可正常结束 |
| 22 | 已修复（需环境/运维验证） | 实名 WebView 域名白名单 + 同源回跳；生产域名待确认 |
| 23 | 已修复 | 地图缺配置改为用户可理解提示，开发提示仅在非生产 |
| 24 | 已修复（需环境/运维验证） | 复合外键迁移 + 基线合并 + 幂等/回滚/跨租户拒绝脚本验证 |
| 25 | 已修复（需环境/运维验证） | 证书目录最小挂载；需部署 certbot deploy hook |
| 26 | 已修复 | Nginx 400s/keepalive + Python 心跳 + 客户端忽略注释帧与整体时限 |
| 27 | 已修复 | `requirements.lock` 含哈希、基础镜像按 digest 固定、CI 锁新鲜度检查 |
| 28 | 已修复 | 版本+SHA 双标签、摘要清单与回滚命令脚本 |
| 29 | 已修复 | 批量完成区分已完成/已不存在/失败并显式反馈 |
| 30 | 已修复 | CSV 超长字段拒绝并返回行级原因，不再截断 |
| 31 | 已修复 | 同名组织按名称/完整路径消歧，仍多义返回 ambiguous |
| 32 | 已修复 | 人员列表授权与分页下推 SQL，详情批量装配 |
| 33 | 已修复 | 租户写路径先加锁再复检状态与权限，含并发测试 |
| 34 | 已修复 | 平台租户分页与聚合查询；管理端适配 `{total,items}` |
| 35 | 已修复 | `tenant_admin_persons` 显式关联与回填，编号冲突不再复用 |
| 36 | 已修复 | 取消/关闭实名认证即清除姓名、证件号与设备信息 |
| 37 | 已修复 | 头像优先使用文件元数据大小，未知时单次读取 |
| 38 | 已修复 | SMTP 启用 STARTTLS 时同时要求 `starttls.required` |
| 39 | 已修复 | 验证码两阶段发送，供应商失败释放冷却但保留 IP 计数 |
| 40 | 已修复 | 移动端启动/同意/重试统一使用 `isUnauthorized` |
| 41 | 已修复 | 安装冲突文档改为核对包名与签名，警示卸载会删除数据 |
| 42 | 已修复 | 管理端 README 按实际目录重写 |
| 43 | 已修复（需环境/运维验证） | 文档交付范围说明 + 模块 README 提示；仓库仍未纳入 docs/ |
| 44 | 已修复 | 删除 `model_text`、`green` 导出与历史重建注释 |
| 45 | 已修复 | 参数类型错误按数字/时间/布尔分别返回 |
| 46 | 已修复 | CI 增加 PostgreSQL 作业运行 AI 集成检查 |
| 47 | 已修复 | 两个 PG 脚本拒绝可重定向的 libpq 环境变量 |
| 48 | 已修复 | 允许列表序列额外校验 UPDATE，实测拒绝并回滚 |
| 49 | 已修复（需环境/运维验证） | 提醒 30 天滚动窗口 + 前台/点击补排 + 上限告知 |
| 50 | 已修复 | 统计按紧急度时间边界与前后台切换刷新 |
| 51 | 已修复 | 下载状态与版本哈希/URL/大小绑定，安装前复核 |
| 52 | 已修复 | 审计筛选请求代次，成功后清除旧错误 |
| 53 | 已修复 | 部门审计按组织隔离，加载更多去重且丢弃过期请求 |
| 54 | 已修复（需环境/运维验证） | `chronoflow_app` 最小权限角色与权限矩阵脚本；需按文档执行 |
| 55 | 已修复 | 用户与管理员的令牌版本失效（`uv:`/`av:`），停用后不可复活 |
| 56 | 已修复 | Java 实际签发令牌的 Python 互操作测试 |
| 57 | 已修复 | 保留策略+去标识读取+保留任务（默认关闭，可配置） |
| 58 | 已修复 | 日历/待办地图统一同意流程与撤回 |
| 59 | 已修复 | 换手机号/改密撤销全部会话，客户端主动重登 |
| 60 | 已修复 | CI 使用根 `npm run check:rules`，覆盖 mobile/plugins |
| 61 | 已修复 | 列表/详情/导出/审核统一只读与可写范围规则 |
| 62 | 已修复 | 新增 `POST /auth/consent`，客户端失败持久化后重试 |
| 63 | 已修复 | 审计/内容/反馈使用稳定响应类型，控制器不再依赖 mapper |
| 64 | 已修复 | 管理端「站内通知」入口、分页与已读 |
| 65 | 已修复 | Expo 更新插件模板不匹配即让预构建失败，注册幂等 |
| 66 | 已修复 | 每次确认使用独立状态，不再沿用上一次输入 |
| 67 | 已修复 | 会话失效分类 + 稳定 `code` 契约，普通 403 不清会话 |
| 68 | 已修复 | 时区感知的重复结束日期校验，客户端发送带偏移时间 |
| 69 | 已修复 | 跳过日期规范化、发生日校验、500 上限与规则变更重建 |
| 70 | 已修复 | 生产拒绝明文 MCP，除非显式 allowlist |
| 71 | 已修复 | 头像对象存储调用移出数据库事务，补偿与重试 |
| 72 | 已修复 | 头像合并到最新账号状态，避免覆盖新字段 |
| 73 | 已修复 | CI 显式校验 patch-package 补丁可应用 |
| 74 | 已修复 | 转场几何纯函数化，静止位置与旧帧快照修正 |
| 75 | 已修复 | 流式输出/工具事件资源预算，超限截断或终止并释放租约 |
| 76 | 已修复 | 移动端组织待办展示与完成，独立于个人待办 |

### 统一验证（本轮复核）

- Java：`./mvnw -o verify` → **160 项测试通过**（JUnit、Mockito、Testcontainers PostgreSQL，含刚合并的 `schema.sql` 基线）。
- Python：`python -m unittest discover -s tests` → **42 项通过**；`tests/check_postgres_chat.py` 在一次性 PostgreSQL 17 容器上以受限角色跑通 HTTP/SSE/重试/锁/令牌版本检查。
- Admin：`npm run verify` → 类型检查、6 个测试文件、`vite build` 全部通过。
- Mobile：`npm run verify` → 类型检查、29 个测试文件全部通过。
- 静态规则：`node scripts/check-rules.mjs` → 通过（118 个文件）。
- 基础设施：两份 `docker compose config --quiet`、`nginx -t`、两个镜像非 root 构建与运行、`scripts/test-app-db-role.sh`、`scripts/test-tenant-relations.sh`、`scripts/test-ai-db-role.sh`、`scripts/check-python-lock.sh`、`scripts/build-release-images.sh` 均按报告通过。

### 仍需环境或运维执行

- 移动端真机/模拟器：通知排程、转场动画、更新下载与安装、组织待办、地图同意、实名认证跳转。
- 真实第三方：短信、邮件 SMTP/DirectMail、对象存储、阿里云实人认证、模型与 MCP。
- 部署：证书目录与 certbot hook、数据库角色迁移顺序、Nginx 真实慢上游与 SSE、镜像摘要在发布环境的记录与回滚。
- CI：三条工作流未在 GitHub 上实际运行；`docs/`、`scripts/`、`.github/`、`package.json` 仍未纳入版本控制，推送范围需确认。
- 保留任务默认关闭，需在部署配置显式开启后才会删除过期记录。
