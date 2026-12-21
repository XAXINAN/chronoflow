# 接口约定

**范围：** 本地服务路径；杭州网关对外提供 `/api` 前缀。接口的字段、约束和错误行为以对应控制器、请求模型和测试为准。文档总览见 [README](README.md)，技术约束见[技术需求说明](技术需求说明.md)，设计与模块归属见[技术设计分析](技术设计分析.md)。

## 入口与身份

| 入口 | 服务 | 身份 |
| --- | --- | --- |
| `GET /health`、`GET /ready` | Java 或 Python 的本地服务 | 公开；`ready` 检查数据库连接及部分必需表 |
| `GET /app/version` | Java | 公开 |
| `/auth/request-code`、`/auth/verify`、`/auth/password` | Java | 公开；验证码登录或已设密码的手机号登录，签发用户令牌 |
| `/auth/*`、`/events`、`/todos` | Java | 除上述公开接口外使用用户 Bearer 令牌 |
| `/admin/login` | Java | 管理员登录 |
| `/admin/*`、`/platform/*` | Java | 管理员 Bearer 令牌及相应权限 |
| `/ai/*` | Python | 使用用户 Bearer 令牌 |

管理员使用 `POST /admin/logout` 撤销当前管理员令牌；普通用户使用 `POST /auth/logout`。撤销成功后该令牌立即失效，其他令牌不受影响。网络故障时客户端仍可清除本地会话，但服务端令牌会在原到期时间前保持有效。

Java 新签发的普通用户令牌带 `type=user`；为兼容此前签发的令牌，Java 和 Python 暂时仍接受缺少该声明的用户令牌，并拒绝其他类型。管理员令牌必须带 `type=admin`。收紧兼容校验前，须确认旧令牌已过有效期，并同时调整两端验证。

用户与管理员令牌都携带 `ver` 声明（缺失按 0）。停用账号、更换手机号、设置或修改个人密码会提升账号令牌版本，旧令牌立即失效（包括发起操作的设备），客户端须重新登录；停用管理员会使既有管理员令牌失效。认证失败响应在 `detail` 之外返回稳定的 `code`：`unauthenticated`、`account_disabled`、`session_invalid`、`forbidden`。调用方应优先依据 `code` 区分“会话失效”与“普通权限不足”，普通 403 不应清除本地会话。

`POST /auth/consent` 使用用户令牌提交 `{legal_policy_version, age_confirmed, accepted_at}` 记录最新同意版本。服务端按 `accepted_at` 比较，不接受比现有记录更旧的同意时间；重复或过期提交返回 `{"ok":true,"updated":false}`，非法请求体返回 422。

`GET /auth/me` 返回公开的 `chronoflow_number`（时纪号）和 `chronoflow_number_change_available_at`。新账号系统随机分配 9 位大小写字母和数字（两者均至少包含一个），冲突较多时自动扩位；`PATCH /auth/profile/chronoflow-number` 接收 `{"number":"new_name"}`，允许 6 至 20 位 ASCII 字母、数字、下划线，区分大小写并保持唯一。修改成功后一年内不可再次修改（429），号码已占用或处于保留期返回 409；修改或注销后的旧号保留一年。内部 `id` 字段仍供现有客户端关联数据，用户界面展示时纪号。

网关示例：本地 Java 的 `/events` 对外为 `/api/events`；本地 Python 的 `/ai/quick-entry` 对外为 `/api/ai/quick-entry`。`/api/ai/*` 和其他路径由 Nginx 转发到不同服务。不要将用户令牌与管理员令牌混用。

## 主要接口分组

- 日程：`GET/POST /events`、`PUT/DELETE /events/{id}`、`POST /events/{id}/skip`。
- 待办：`GET/POST /todos`、`PATCH/DELETE /todos/{id}`。
- 附件：`POST /attachments/upload-url`、`POST /attachments/complete`、`DELETE /attachments/{id}`、`GET /attachments/{id}/url`。
- 用户资料：`/auth/me`、`/auth/profile/*`、`/auth/realname*`、`/auth/phone-change/*`、`/auth/email/*` 和 `DELETE /auth/account`。
- 管理：`/platform/accounts`、`/platform/admins`、`/platform/audit`。



`DELETE /auth/account` 删除个人日程、待办、附件、邮箱、实名信息和用户行。头像、附件和待上传对象进入异步清理队列，响应不保证对象存储已即时删除。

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

### 批量添加日程

`POST /events/batch` 使用用户令牌，接收 `{ "request_id": "唯一请求标识", "events": [...] }`，每批 1 至 20 条，日程字段与 `POST /events` 一致。服务在一个事务中创建所有日程；同一用户以相同请求标识和内容重试会返回已有结果，内容不一致返回 409。批量接口不绑定识别附件。请求标识按账号隔离，注销账号时随之删除。

## 附件

个人日程与待办支持**最多 5 个附件，单个不超过 15 MB**。允许的类型：`image/jpeg`、`image/png`、`image/webp`、`application/pdf`、Word（`.doc/.docx`）、Excel（`.xls/.xlsx`）、PowerPoint（`.ppt/.pptx`）和 `text/plain`。附件私有存储在对象存储中，读取使用短期签名地址。

上传为三步：申请签名 → 直传 OSS → 通知服务端完成。

1. `POST /attachments/upload-url`，请求 `{"file_name":"合同.pdf","content_type":"application/pdf","size_bytes":123456}`；返回 `{"upload_id","upload_url","method":"PUT","headers","expires_at","max_bytes"}`。按返回的 `method` 和全部 `headers` 将文件 PUT 到 `upload_url`，包括服务端加密头，不得更改签名头。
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

Python 文档与 OpenAPI 端点默认不公开；可在 `app/backend/ai` 目录运行 `python scripts/export_openapi.py` 导出接口快照。
