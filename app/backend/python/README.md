# Python AI 服务

本模块提供可配置启用的 AI 对话、上下文、流式响应和工具审计；AI 默认关闭。用户身份和业务数据由 Java 服务管理。全项目首版数据库结构位于 `../../../database/schema.sql`，仅用于初始化新建空库。

> 本文档引用仓库根目录的 `docs/`。导出或推送源码时必须同时包含 `docs/`、`scripts/` 与 `.github/`，否则以下链接在远端不可用；交付范围说明见 `docs/deployment.md` 的「文档交付范围」。

- [系统架构与数据库权限](../../../docs/architecture.md)
- [本地启动与测试](../../../docs/development.md)
- [AI 路由与事件](../../../docs/api.md)
- [生产部署](../../../docs/deployment.md)

服务端 Skill 的目录格式见 [Skill 说明](app/agent/skills/README.md)。

## 可配置边界

- `CHAT_CONVERSATION_PAGE_LIMIT`（默认 100，最大 500）与 `CHAT_MESSAGE_PAGE_LIMIT`（默认 200，最大 1000）：会话与消息接口的默认分页大小；接口仍返回 JSON 数组，`limit`/`offset` 为可选查询参数。
- `CHAT_HISTORY_CONTEXT_LIMIT`（默认 400）：单次生成最多加载的未压缩消息数；超出时先压缩最旧窗口，避免读取完整历史。
- `AGENT_STREAM_MAX_CONTENT_CHARS` / `AGENT_STREAM_MAX_REASONING_CHARS`（默认 100000）：流式回复与推理的字符预算，超出部分截断并发送 `budget.limit` 事件。
- `AGENT_STREAM_MAX_TOOL_CALLS`（默认 32）与 `AGENT_STREAM_MAX_TOOL_PAYLOAD_BYTES`（默认 65536）：工具调用次数与单个参数/结果负载预算；超次数时终止并返回 `STREAM_BUDGET_EXCEEDED`，超负载替换为截断标记。
- `AGENT_STREAM_HEARTBEAT_SECONDS`（默认 15）：等待模型事件时发送 SSE 注释帧 `: heartbeat` 的间隔；心跳不会写入数据库或消息内容，客户端断开时会取消上游读取并释放会话租约。
- `AI_STREAM_TIMEOUT_BUDGET_SECONDS`（默认 400，对应 Nginx `proxy_read_timeout`）：生产环境启动时校验 `QWEN_TIMEOUT_SECONDS × (QWEN_MAX_RETRIES + 1) + AGENT_STREAM_HEARTBEAT_SECONDS` 不超过该预算，否则拒绝启动。
- `AGENT_MCP_ALLOW_INSECURE_HOSTS`：生产环境使用明文 HTTP MCP 的显式主机名允许列表（逗号分隔）；未配置时生产环境只接受 HTTPS。

## 令牌版本

Python 认证读取 Java 用户 JWT 的 `ver` 声明（缺失按 0），并从既有 `revoked_user_tokens` 表的 `uv:<userId>:<version>` 记录取该用户最大版本；`ver` 小于该值时返回 401。查询只读取 `token_hash` 列，沿用受限 AI 角色已有的 `SELECT (token_hash, expires_at)` 授权，不需要新增表权限。原有令牌哈希撤销检查保持不变。

## 验证

- `python -m unittest discover -s tests -v`：SQLite 单元/HTTP 测试。`tests/test_ai_service.py` 会在 `java` 可用时调用 `app/backend/java/scripts/GenerateUserJwt.java` 生成真实 Java 签名令牌并验证类型、过期和撤销语义；无 Java 时跳过该用例。也可手动执行 `java app/backend/java/scripts/GenerateUserJwt.java "$JWT_SECRET" 1 user 0 3600` 生成同类令牌。
- `tests/check_postgres_chat.py`：需要本地 PostgreSQL 测试库（库名以 `_test` 结尾）及 `TEST_ADMIN_DATABASE_URL`，验证会话锁、连接中断、重试和 HTTP/SSE。CI 的 `python-postgres` job 使用 PostgreSQL 17 服务、初始化 `database/schema.sql`、通过 `database/scripts/provision-ai-role.sql` 创建受限角色后执行该脚本。

图片识别草稿使用 `QWEN_VISION_MODEL`（留空时使用 `QWEN_MODEL`），需要对应模型具备视觉输入权限。图片仅用于本次模型请求；识别结果需要用户确认后由 Java 业务接口创建日程或待办。图片最大 750 KB，不会自动保存为附件。
