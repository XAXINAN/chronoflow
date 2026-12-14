# 接口约定

**范围：** 本地服务路径；杭州网关对外提供 `/api` 前缀。接口的字段、约束和错误行为以对应控制器、请求模型和测试为准。

## 入口与身份

| 入口 | 服务 | 身份 |
| --- | --- | --- |
| `GET /health`、`GET /ready` | Java 或 Python 的本地服务 | 公开；`ready` 检查数据库连接及部分必需表 |
| `GET /app/version` | Java | 公开 |
| `/auth/request-code`、`/auth/verify` | Java | 公开；签发用户令牌 |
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
- 用户资料：`/auth/me`、`/auth/profile/*`、`/auth/realname*`、`/auth/phone-change/*`、`/auth/email/*` 和 `DELETE /auth/account`。
- 用户租户申请：`/me/tenants`、`/me/tenants/lookup`、`/me/tenants/join`、`/me/tenants/requests`。
- 管理：`/platform/tenants`、`/platform/accounts`、`/platform/admins`、`/platform/audit`，以及 `/tenant/orgs`、`/tenant/persons`、`/tenant/memberships`、`/tenant/join-requests`。
- AI：会话列表和创建、消息列表、删除会话、`POST /ai/chat`、`POST /ai/chat/stream`、`POST /ai/schedule/parse`、`POST /ai/voice/recognize` 和工具审计。AI 关闭时这些路由不注册。

AI 路由的正常响应及已处理的错误响应设置 `Cache-Control: no-store`。AI SSE 事件包括 `content.delta`、`reasoning.delta`、`tool.call`、`memory.compacted`、`complete` 和 `error`。同一既有会话并发生成返回 409；客户端应等待当前生成结束后重试。

`POST /ai/schedule/parse` 接收 `{"ocr_text": "…"}`，用通义千问把移动端本地 OCR 出的文字解析为日程数组 `[{title, event_date, event_time, location, remark}]`（`location`/`remark` 可为 null）。识别由移动端 `rn-mlkit-ocr` 在设备本地完成；该接口与其它 AI 路由一起受 `AI_CHAT_ENABLED` 开关控制，未配置模型时返回 503。

`POST /ai/voice/recognize` 以 multipart 上传音频 `file`（支持 amr/mp3/wav/m4a/aac/flac/ogg/opus，上限 10MB），服务端用 DashScope paraformer 实时 ASR 转文字后复用同一套日程解析，返回与 `/ai/schedule/parse` 相同的日程数组；压缩音频由服务端 ffmpeg 转为 wav。

等待模型回复期间，服务端应周期性发送 SSE 注释帧（以 `:` 开头的行，例如 `: heartbeat`）保活；此类帧不是事件，客户端解析器必须忽略。超时预算（模型单次 120s、最多 2 次重试、Nginx 读超时 400s、移动端空闲超时 150s）见[部署与运维](deployment.md#ai-流式超时预算)。客户端在空闲超时或用户取消时应中断连接，服务端应取消上游模型请求并释放会话租约。

`DELETE /auth/account` 对仍绑定部门账号的用户返回 409，须先解绑并按要求完成主管理员交接。成功响应表示数据库事务已完成；头像和待上传对象会进入异步清理队列，成功响应不保证对象存储已即时删除。

注销会删除个人日程、待办、AI 会话及工具审计、邮箱、实名信息和用户行。组织反馈和部门审计按[产品文档](product.md#数据保留与注销)的有界保留期保留：`organization_feedback.author_user_id` 与部门审计的操作者 ID 置空；反馈读取路径在该字段为空时不再经 `account_id` 返回工号，`personnelNumber` 固定返回“已注销成员”，正文与处理记录保留。组织站内通知随用户删除。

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

通过 `POST /events` 提交时使用 `Authorization: Bearer <用户令牌>`；标题、时间、地点名和坐标为必填。`GET /events` 可选用带偏移的 `start`、`end` 参数筛选。创建待办可提交 `{"title":"准备会议","completed":false}`，时间和地点字段可选。具体边界和重复规则以服务端校验为准。

`GET /events` 与 `GET /todos` 支持可选的 `limit`（默认与上限 500）和 `offset`，响应体仍为数组，并返回 `X-Total-Count`、`X-Limit`、`X-Offset`、`X-Has-More` 响应头。客户端必须依据 `X-Has-More` 继续翻页，不能把单页结果当作完整集合；排序分别为 `(start_at,id)` 与 `(completed,created_at desc,id desc)`。日程备注上限 4000 字符；重复日程的结束日期不得早于 `start_at` 所在本地日期（按请求中的时区偏移判断）；跳过日期必须是重复规则的发生日且最多 500 个。

## 错误与契约

身份失效或缺少令牌通常返回 401，权限不足或账户停用返回 403，Java 认证数据库不可用返回 503（不应清除仍可能有效的本地会话），请求校验失败返回 422，实际业务冲突可能返回 409。错误 JSON 通常包含 `detail`；认证类错误另带 `code`（见「入口与身份」）。参数类型错误按目标类型返回 `int_parsing`、`datetime_parsing` 或 `bool_parsing`，`loc` 精确到参数名。调用方应同时处理字符串和结构化校验错误，不应依赖内部异常信息。

Python 文档与 OpenAPI 端点默认不公开；仓库中的 `app/backend/python/contracts/` 保存开关开启和关闭时的快照。可从 Python 模块目录使用 `python scripts/export_openapi.py --output /tmp/ai-disabled.json`，或添加 `--ai-enabled` 生成启用快照。Java 的请求、响应和鉴权以源码及 PostgreSQL API 集成测试为准。

## 组织与部门接口（开发中）

以下接口属于新的部门身份模型，与旧的租户申请接口分开。`tenant` 和管理接口路径中的部门键是服务端内部主键；用于申领的是组织公开 ID（创建组织返回的 `organization_id`）及组织内的公开部门 ID（`department_id`）。不同组织的公开部门 ID 可以重复；创建接口另返回 `department_key` 供管理接口使用。除平台创建接口使用平台管理员令牌外，其余接口使用个人账号令牌，所有管理操作由服务端检查当前部门范围。接口与数据库迁移仍在开发，尚未作为正式发布契约。

- `POST /platform/organizations` 创建组织、一级部门和待申领主管理员。
- `POST /auth/department-admin/request-code`、`POST /auth/department-admin/verify` 使用个人手机号验证码登录部门工作台；仅已有管理员身份者可登录。验证码错误返回 401，验证通过但没有任何部门管理员身份返回 403（“该账号没有部门管理权限”）。
- `GET /department-admin/departments` 返回当前个人账号可管理的部门；部门子资源支持创建下级部门、部门账号和管理员授权。`GET …/departments/{department}/accounts` 列出该部门账号；创建管理员账号（`administrator=true`）属高危操作，仅本部门或上级主管理员可执行，后增加的管理员执行返回 403。
- `GET /me/department-accounts`、`POST /me/department-accounts/claim` 查询和申领部门身份；自行解绑及管理员重置、强制解绑均需对应操作的短信验证码。
- `GET/POST /department-admin/organizations/{tenant}/content`，`PUT/DELETE /department-admin/organizations/{tenant}/content/{id}` 管理组织内容；`GET /me/organization-content` 查询当前身份可见内容；`PUT /me/organization-content/{id}/completion` 按个人标记待办完成状态。
- `POST /me/organization-feedback` 提交反馈；部门管理员按授权范围查询和处理 `/department-admin/organizations/{tenant}/feedback`。

内容的可见范围是明确指定的部门集合，成员当前有效身份与集合相交时可见；编辑和删除须对内容的全部原有可见部门有权限。待办完成状态按个人保存。解绑后不再通过该部门身份访问内容。

批量创建成员使用 `POST /department-admin/organizations/{tenant}/departments/{department}/accounts/import`，以 multipart `file` 上传单工作表 `.xlsx`；首行包含“工号/学号”和“初始密码”，均须为文本单元格，最多 500 行，文件上限 1 MiB，整个 multipart 请求上限 2 MiB。响应按行返回创建结果，不返回密码；批次协议字段为 `protocol`（`per_row`）、`committed_rows`、`failed_rows` 与 `retry_guidance`，与原有 `created`/`failed`/`rows` 并存。超长姓名（>80）、工号（>40）或组织列（>2000）按行报错而不截断；同名组织按名称或完整路径消歧，仍多义时返回 `status=ambiguous` 并列出候选，不会静默取第一条。个人账号密码可经短信验证使用 `POST /me/password/request-code` 和 `PUT /me/password` 设置，部门管理员可通过 `POST /auth/department-admin/password` 登录（凭证错误 401，无管理员身份 403；连续失败 5 次锁定 15 分钟）。主管理员交接产生站内通知，通过 `GET /me/organization-notifications` 获取。

部门主管理员可通过部门的 `/move` 和 `/delete` 操作调整层级或删除叶子部门；服务端要求主管理员范围和显式确认，不允许移动一级部门或造成环。删除仅允许没有下级部门的部门：仍存在下级部门时返回 409「请先处理下级部门」；删除会撤销该部门下所有账号、移除该部门的内容可见范围并保留历史审计，成员需重新申领，界面须在确认前明确告知。上级主管理员通过 `/primary-recovery/{successor}/request-code` 及 `/primary-recovery/{successor}` 验证短信并恢复下级主管理员；一级部门由平台管理接口处理。平台可先创建供接任人申领的管理员账号。`GET /department-admin/organizations/{tenant}/audit` 返回当前管理范围内的部门审计。

部门成员账号可通过短信验证后的 `/accounts/{account}/revoke` 撤销；管理员须先撤销管理员权限，主管理员须先交接。App 自行解绑（`POST /me/department-accounts/{account}/unbind*`）同样要求：主管理员和后增加的管理员都须先完成主管理员交接（管理员身份被撤销后可按普通成员解绑）。平台管理员可通过 `POST /platform/organization-recovery/{code}/cancel` 注销组织，须填写原因并确认；注销会撤销组织下所有部门账号、使组织内容失效、清空内容可见范围并向受影响的管理员发送站内通知，同时保留历史审计，不可通过旧租户状态接口恢复。其他组织身份及个人账号不受影响；即使一级部门已没有主管理员，平台仍可注销。

组织内容、反馈、部门审计和组织通知列表支持 `limit`（1–100，默认 100）和 `before`（上一页最后一条记录的 ID）；结果按 ID 倒序，下一页使用 `before`。管理端先校验并过滤有权访问的部门，再应用分页。

管理接口的分页统一使用 `page`（从 1 开始）与 `size`，响应为 `{total, items}`：`GET /platform/tenants`（支持 `q` 与 `status`）、`GET /admin/admins`、`GET /admin/users`、`GET /tenant/persons`、`GET /tenant/memberships`、`GET /tenant/join-requests`。`GET /tenant/persons/{id}` 对部分管理范围的人员返回 200，只包含调用者有权管理的组织归属；写操作仍按授权范围返回 403。待审核队列只返回调用者有权审核的申请。
