# 接口约定

**范围：** 本地服务路径；杭州网关对外提供 `/api` 前缀。接口的字段、约束和错误行为以对应控制器、请求模型和测试为准。

## 入口与身份

| 入口 | 服务 | 身份 |
| --- | --- | --- |
| `GET /health`、`GET /ready` | Java 或 Python 的本地服务 | 公开；`ready` 检查数据库连接及部分必需表 |
| `GET /app/version` | Java | 公开 |
| `/auth/request-code`、`/auth/verify`、`/auth/password` | Java | 公开；验证码登录或已设密码的手机号登录，签发用户令牌 |
| `/auth/*`、`/events`、`/todos`、`/me/tenants/*` | Java | 除上述公开接口外使用用户 Bearer 令牌 |
| `/admin/login` | Java | 管理员登录 |
| `/admin/*`、`/platform/*`、`/tenant/*` | Java | 管理员 Bearer 令牌及相应权限 |
| `/ai/*` | Python | 启用功能后使用用户 Bearer 令牌 |

管理员使用 `POST /admin/logout` 撤销当前管理员令牌；普通用户及部门管理员使用 `POST /auth/logout`。撤销成功后该令牌立即失效，其他令牌不受影响。网络故障时客户端仍可清除本地会话，但服务端令牌会在原到期时间前保持有效。

Java 新签发的普通用户令牌带 `type=user`；为兼容此前签发的令牌，Java 和 Python 暂时仍接受缺少该声明的用户令牌，并拒绝其他类型。管理员令牌必须带 `type=admin`。收紧兼容校验前，须确认旧令牌已过有效期，并同时调整两端验证。

用户与管理员令牌都携带 `ver` 声明（缺失按 0）。停用账号、更换手机号、设置或修改个人密码会提升账号令牌版本，旧令牌立即失效（包括发起操作的设备），客户端须重新登录；停用管理员或停用其所属租户会使既有管理员令牌失效。认证失败响应在 `detail` 之外返回稳定的 `code`：`unauthenticated`、`account_disabled`、`tenant_disabled`、`session_invalid`、`forbidden`。调用方应优先依据 `code` 区分“会话失效”与“普通权限不足”，普通 403 不应清除本地会话。

`POST /auth/consent` 使用用户令牌提交 `{legal_policy_version, age_confirmed, accepted_at}` 记录最新同意版本。服务端按 `accepted_at` 比较，不接受比现有记录更旧的同意时间；重复或过期提交返回 `{"ok":true,"updated":false}`，非法请求体返回 422。

网关示例：本地 Java 的 `/events` 对外为 `/api/events`；本地 Python 的 `/ai/chat` 对外为 `/api/ai/chat`。`/api/ai/*` 和其他路径由 Nginx 转发到不同服务。不要将用户令牌与管理员令牌混用。

## 主要接口分组

- 日程：`GET/POST /events`、`PUT/DELETE /events/{id}`、`POST /events/{id}/skip`。
- 待办：`GET/POST /todos`、`PATCH/DELETE /todos/{id}`。
- 附件：`POST /attachments/upload-url`、`POST /attachments/complete`、`DELETE /attachments/{id}`、`GET /attachments/{id}/url`。
- 用户资料：`/auth/me`、`/auth/profile/*`、`/auth/realname*`、`/auth/phone-change/*`、`/auth/email/*` 和 `DELETE /auth/account`。
- 用户租户申请：`/me/tenants`、`/me/tenants/lookup`、`/me/tenants/join`、`/me/tenants/requests`。
- 管理：`/platform/tenants`、`/platform/accounts`、`/platform/admins`、`/platform/audit`，以及 `/tenant/orgs`、`/tenant/persons`、`/tenant/memberships`、`/tenant/join-requests`。
- AI：会话列表和创建、消息列表、删除会话、`POST /ai/chat`、`POST /ai/chat/stream` 和工具审计。AI 关闭时这些路由不注册。

AI 路由的正常响应及已处理的错误响应设置 `Cache-Control: no-store`。AI SSE 事件包括 `content.delta`、`reasoning.delta`、`tool.call`、`memory.compacted`、`complete` 和 `error`。同一既有会话并发生成返回 409；客户端应等待当前生成结束后重试。

等待模型回复期间，服务端应周期性发送 SSE 注释帧（以 `:` 开头的行，例如 `: heartbeat`）保活；此类帧不是事件，客户端解析器必须忽略。超时预算（模型单次 120s、最多 2 次重试、Nginx 读超时 400s、移动端空闲超时 150s）见[部署与运维](deployment.md#ai-流式超时预算)。客户端在空闲超时或用户取消时应中断连接，服务端应取消上游模型请求并释放会话租约。

`DELETE /auth/account` 对仍绑定租户管理员身份或部门账号的用户返回 409，须先解绑并按要求完成主管理员交接。成功响应表示数据库事务已完成；头像、附件和待上传对象会进入异步清理队列，成功响应不保证对象存储已即时删除。

注销会删除个人日程、待办、附件、AI 会话及工具审计、邮箱、实名信息和用户行。组织反馈和部门审计按[产品文档](product.md#数据保留与注销)的有界保留期保留：`organization_feedback.author_user_id` 与部门审计的操作者 ID 置空；反馈读取路径在该字段为空时不再经 `account_id` 返回工号，`personnelNumber` 固定返回“已注销成员”，正文与处理记录保留。组织站内通知随用户删除。

## 请求示例

以下均为测试示例，`BASE_URL` 指向已授权的测试环境；不要在共享终端或日志中暴露真实令牌。

```bash
curl -X POST "$BASE_URL/auth/request-code" \
  -H 'Content-Type: application/json' \
  -d '{"phone":"13800000000"}'
```

验证接口需要 `phone`、`code`、`age_confirmed` 和 `legal_policy_version`。只有测试环境明确配置开发验证码时才能使用测试验证码，生产短信行为取决于供应商配置。

创建单次日程的请求体示例（`start_at` 带时区偏移，坐标仅作示例）：

```json
{
  "title": "团队会议",
  "start_at": "2027-01-15T10:00:00+08:00",
  "place_name": "会议地点",
  "latitude": 30.25,
  "longitude": 120.16,
  "notes": null,
  "address": null,
  "recurrence": null,
  "reminder_minutes": 10
}
```

通过 `POST /events` 提交时使用 `Authorization: Bearer <用户令牌>`；标题和时间为必填，地点为选填。地点名称可以单独提交；经纬度可以不填，若填写则必须同时提供且附带地点名称。`GET /events` 可选用带偏移的 `start`、`end` 参数筛选。创建待办可提交 `{"title":"准备会议","completed":false}`，时间和地点字段可选。具体边界和重复规则以服务端校验为准。

### 附件

个人日程与待办支持**最多 5 个附件，单个不超过 15 MB**。允许的类型：`image/jpeg`、`image/png`、`image/webp`、`application/pdf`、Word（`.doc/.docx`）、Excel（`.xls/.xlsx`）、PowerPoint（`.ppt/.pptx`）和 `text/plain`。附件私有存储在对象存储中，读取使用短期签名地址。

上传为三步：申请签名 → 直传 OSS → 通知服务端完成。

1. `POST /attachments/upload-url`，请求 `{"file_name":"合同.pdf","content_type":"application/pdf","size_bytes":123456}`；返回 `{"upload_id","upload_url","method":"PUT","headers","expires_at","max_bytes"}`。按返回的 `method` 和 `headers` 将文件 PUT 到 `upload_url`，不得修改 `Content-Type`。
2. `POST /attachments/complete`，请求 `{"upload_id":"..."}`；返回附件对象 `{"id","file_name","content_type","size_bytes","image","url","created_at"}`。服务端会校验对象大小与类型；同一 `upload_id` 重复调用返回同一附件。
3. 保存日程/待办时，在 `POST /events`、`PUT /events/{id}`、`POST /todos`、`PATCH /todos/{id}` 中携带 `attachment_ids`（最多 5 个）。只可绑定当前用户的、尚未绑定或已绑定到当前条目的附件。

附件语义：
- `PUT /events/{id}`：缺少 `attachment_ids` 或为 `null` 时**保持现有附件**（兼容旧客户端）；`[]` 清空；非空数组精确替换。
- `PATCH /todos/{id}`：缺少该字段或为 `null` 时保持不变；`[]` 清空；非空数组替换。
- 仅修改附件的 PATCH 请求同样生效。
- `GET /events`、`POST/PUT /events`、`GET /todos`、`POST/PATCH /todos` 的响应包含 `attachments` 数组；`url` 为 15 分钟签名地址，存储未配置或签名失败时为 `null`。
- `GET /attachments/{id}/url` 返回刷新后的 `{"url","expires_at"}`，用于地址过期后重试。PDF 与纯文本另带 `preview_path`：将其拼在 API 根地址后（如 `https://chronocloud.top/api` + `preview_path`）可直接交给系统浏览器在线预览；该链接使用 5 分钟 HMAC 令牌，不需要 Bearer 头。
- 图片在 App 内预览；PDF 与纯文本由 Java 代理以 `Content-Disposition: inline` 输出；Office 文件没有 `preview_path`，使用 OSS 下载地址并由系统应用打开。OSS 默认域名会强制下载，因此不能直接内联预览。
- `DELETE /attachments/{id}` 仅删除尚未绑定的附件；已绑定返回 409，应从日程/待办保存时的 `attachment_ids` 中移除。
- 上传完成但未绑定的附件会在 24 小时后由清理任务删除；删除日程/待办或注销账号会异步清理对象存储。

`GET /events` 与 `GET /todos` 支持可选的 `limit`（默认与上限 500）和 `offset`，响应体仍为数组，并返回 `X-Total-Count`、`X-Limit`、`X-Offset`、`X-Has-More` 响应头。客户端必须依据 `X-Has-More` 继续翻页，不能把单页结果当作完整集合；排序分别为 `(start_at,id)` 与 `(completed,created_at desc,id desc)`。日程备注上限 4000 字符；重复日程的结束日期不得早于 `start_at` 所在本地日期（按请求中的时区偏移判断）；跳过日期必须是重复规则的发生日且最多 500 个。

## 错误与契约

身份失效或缺少令牌通常返回 401，权限不足或账户停用返回 403，Java 认证数据库不可用返回 503（不应清除仍可能有效的本地会话），请求校验失败返回 422，实际业务冲突可能返回 409。错误 JSON 通常包含 `detail`；认证类错误另带 `code`（见「入口与身份」）。参数类型错误按目标类型返回 `int_parsing`、`datetime_parsing` 或 `bool_parsing`，`loc` 精确到参数名。调用方应同时处理字符串和结构化校验错误，不应依赖内部异常信息。

Python 文档与 OpenAPI 端点默认不公开；仓库中的 `app/backend/python/contracts/` 保存开关开启和关闭时的快照。可从 Python 模块目录使用 `python scripts/export_openapi.py --output /tmp/ai-disabled.json`，或添加 `--ai-enabled` 生成启用快照。Java 的请求、响应和鉴权以源码及 PostgreSQL API 集成测试为准。

## 组织与部门接口（开发中）

以下接口属于新的部门身份模型，与旧的租户申请接口分开。`tenant` 和管理接口路径中的部门键是服务端内部主键；用于申领的是组织公开 ID（创建组织返回的 `organization_id`）及组织内的公开部门 ID（`department_id`）。不同组织的公开部门 ID 可以重复；创建接口另返回 `department_key` 供管理接口使用。除平台创建接口使用平台管理员令牌外，其余接口使用个人账号令牌，所有管理操作由服务端检查当前部门范围。接口与数据库迁移仍在开发，尚未作为正式发布契约。

- `POST /platform/tenants` 创建空租户，返回内部 `id` 和公开 `code`，不会创建部门或管理员。`POST /platform/organizations` 为名称兼容入口，接受 `{ "name": "…" }`，返回 `tenant_id` 和 `organization_id`；旧请求如提供一级部门字段将被拒绝，调用方应迁移到新流程。
- `POST /platform/tenants/{tenant}/claimable-administrators`（平台管理员）用 `{ "personnel_number": "…", "initial_password": "…" }` 创建待申领的租户管理员，初始密码有效期 7 天；同路径 `GET` 查询身份状态。`POST …/{id}/revoke` 使用 `{ "reason": "…" }` 撤销身份并记审计。旧模式租户仍使用既有管理员接口，不会自动提升原有成员。
- `POST /me/tenant-administrators/claim`（个人账号）以 `{ "tenant_code": "…", "personnel_number": "…", "password": "…" }` 申领；`GET /me/tenant-administrators` 列出当前有效租户管理员身份。申领凭据只能成功使用一次，并与部门身份共用调用者/来源限流及人员绑定约束。
- `POST /department-admin/organizations/{tenant}/departments` 由已申领的租户管理员创建一级部门，参数为 `name`、`personnel_number`、`initial_password`；返回公开 `department_id`、管理接口使用的内部 `department_key` 和待申领的部门主管理员 `account_id`。一个租户可以有多个一级部门；其他租户或部门管理员不得调用。
- `POST /auth/department-admin/request-code`、`POST /auth/department-admin/verify` 使用个人手机号验证码登录部门工作台；仅已有有效租户管理员或部门管理员身份者可登录。验证码错误返回 401，验证通过但没有管理身份返回 403（“该账号没有租户或部门管理权限”）。
- `GET /department-admin/departments` 返回当前个人账号可管理的部门；部门子资源支持创建下级部门、部门账号和管理员授权。`GET …/departments/{department}/accounts` 列出该部门账号；创建管理员账号（`administrator=true`）属高危操作，仅租户管理员、本部门或上级主管理员可执行，后增加的管理员执行返回 403。
- `GET /me/department-accounts`、`POST /me/department-accounts/claim` 查询和申领部门身份；自行解绑及管理员重置、强制解绑均需对应操作的短信验证码。
- `GET/POST /department-admin/organizations/{tenant}/content`，`PUT/DELETE /department-admin/organizations/{tenant}/content/{id}` 管理组织内容；`GET /me/organization-content` 查询当前身份可见内容；`PUT /me/organization-content/{id}/completion` 按个人标记待办完成状态。
- `POST /me/organization-feedback` 提交反馈；部门管理员按授权范围查询和处理 `/department-admin/organizations/{tenant}/feedback`。

内容的可见范围是明确指定的部门集合，成员当前有效身份与集合相交时可见；编辑和删除须对内容的全部原有可见部门有权限。待办完成状态按个人保存。解绑后不再通过该部门身份访问内容。

批量创建成员使用 `POST /department-admin/organizations/{tenant}/departments/{department}/accounts/import`，以 multipart `file` 上传单工作表 `.xlsx`；首行包含“工号/学号”和“初始密码”，均须为文本单元格，最多 500 行，文件上限 1 MiB，整个 multipart 请求上限 2 MiB。响应按行返回创建结果，不返回密码；批次协议字段为 `protocol`（`per_row`）、`committed_rows`、`failed_rows` 与 `retry_guidance`，与原有 `created`/`failed`/`rows` 并存。超长姓名（>80）、工号（>40）或组织列（>2000）按行报错而不截断；同名组织按名称或完整路径消歧，仍多义时返回 `status=ambiguous` 并列出候选，不会静默取第一条。个人账号密码可经短信验证使用 `POST /me/password/request-code` 和 `PUT /me/password` 设置，App 用户可通过 `POST /auth/password` 使用手机号和已设置的个人密码登录，提交 `phone`、`password`、`age_confirmed` 和 `legal_policy_version`；密码登录不创建账号，忘记密码时可先用短信验证码登录再重设。部门管理员可通过 `POST /auth/department-admin/password` 登录（凭证错误 401，无管理员身份 403；连续失败 5 次锁定 15 分钟）。主管理员交接产生站内通知，通过 `GET /me/organization-notifications` 获取。

部门主管理员可通过部门的 `/move` 和 `/delete` 操作调整层级或删除叶子部门；服务端要求主管理员范围和显式确认，租户管理员可移动一级部门，`parent_id: 0` 表示将部门移为一级部门；任何移动都不得造成环。删除仅允许没有下级部门的部门：仍存在下级部门时返回 409「请先处理下级部门」；删除会撤销该部门下所有账号、移除该部门的内容可见范围并保留历史审计，成员需重新申领，界面须在确认前明确告知。上级主管理员通过 `/primary-recovery/{successor}/request-code` 及 `/primary-recovery/{successor}` 验证短信并恢复下级主管理员；一级部门由租户管理员处理，既有单根租户的旧平台恢复接口保留用于兼容。平台可先创建供接任人申领的管理员账号。`GET /department-admin/organizations/{tenant}/audit` 返回当前管理范围内的部门审计。

部门成员账号可通过短信验证后的 `/accounts/{account}/revoke` 撤销；管理员须先撤销管理员权限，主管理员须先交接。App 自行解绑（`POST /me/department-accounts/{account}/unbind*`）同样要求：主管理员和后增加的管理员都须先完成主管理员交接（管理员身份被撤销后可按普通成员解绑）。平台管理员可通过 `POST /platform/organization-recovery/{code}/cancel` 注销组织，须填写原因并确认；注销会撤销租户管理员身份和租户下所有部门账号、使组织内容失效、清空内容可见范围并向受影响的管理员发送站内通知，同时保留历史审计，不可通过旧租户状态接口恢复。其他组织身份及个人账号不受影响；即使一级部门已没有主管理员，平台仍可注销。

组织内容、反馈、部门审计和组织通知列表支持 `limit`（1–100，默认 100）和 `before`（上一页最后一条记录的 ID）；结果按 ID 倒序，下一页使用 `before`。管理端先校验并过滤有权访问的部门，再应用分页。

管理接口的分页统一使用 `page`（从 1 开始）与 `size`，响应为 `{total, items}`：`GET /platform/tenants`（支持 `q` 与 `status`）、`GET /admin/admins`、`GET /admin/users`、`GET /tenant/persons`、`GET /tenant/memberships`、`GET /tenant/join-requests`。`GET /tenant/persons/{id}` 对部分管理范围的人员返回 200，只包含调用者有权管理的组织归属；写操作仍按授权范围返回 403。待审核队列只返回调用者有权审核的申请。
