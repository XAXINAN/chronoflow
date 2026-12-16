# 部署与运维

本文描述仓库中的杭州部署配置，不表示当前服务器已运行本工作区版本。上线前核对实际服务器配置、镜像、证书、域名、数据库和最近一次变更记录；生产数据和密钥由服务器持有，不放入仓库。

## 文档交付范围

仓库根目录的 `docs/`、`scripts/` 和 `.github/workflows/` 不保证包含在推送到远端的源码范围内；远端读者可能只看到 `app/`、`database/`、`infra/` 和根 `README.md`，此时各模块 README 中的 `docs/` 链接不可用。交付时按以下规则处理：

- 发布版本必须同时交付 `docs/`（开发、架构、部署、接口、产品与发布文档），并与源码使用同一 `git_sha`；不要只交付源码目录。
- 只读源码导出包或镜像构建上下文不包含 `docs/`，因此模块 README 的链接需要以随版本交付的文档包为准；无法确认文档版本时，不要依据旧文档执行迁移或发布。
- 核对命令：`git ls-files docs scripts .github | wc -l` 与目标版本一致，且 `git describe --tags --always` 和部署清单中的 `git_sha` 相同。

## 环境和配置

- 入口：`infra/hangzhou/compose.yaml`；服务包括 PostgreSQL、Java `java-api`、Python `api`，以及 `db-admin` profile 下的 `db-init`、`app-db-setup` 和 `ai-db-setup`。Java 和 Python 分别以各自模块目录作为构建上下文，使用模块内 `.dockerignore` 排除环境文件、凭据和构建产物。
- Java 在本机默认仅监听回环地址；镜像通过 `SERVER_ADDRESS=0.0.0.0` 监听容器网络，杭州 Compose 的宿主机端口仍只绑定回环地址。自行覆盖该变量时需确认代理和健康检查仍可连接。
- 路由：HTTP 重定向及上游 Host 使用固定域名 `chronocloud.top`；若部署域名变更，应同步调整证书、Nginx 和客户端配置。`infra/hangzhou/nginx.conf` 中，`/api/ai/*` 转发 Python，其他 `/api/*` 转发 Java；AI 流需关闭代理缓冲。旧客户端 `18443` 兼容入口也在该配置中。
- Nginx 清除客户端提供的 `Forwarded` 并覆盖 `X-Forwarded-For`，Java 使用代理传递的来源地址进行限流。Java 上游只能由可信代理访问；新增代理或直接暴露服务前必须重新核对转发头信任边界。
- 配置模板：`infra/hangzhou/java.env.example` 和 `infra/hangzhou/python.env.example`。服务器上的 `.env.hangzhou-mobile-api`、`.env.hangzhou-ai` 及 Compose 插值文件由运维安全维护，权限受限。Java 和 Python 的 `JWT_SECRET` 必须一致。
- Compose 插值必须在服务器的 compose 环境文件或 `.compose-secrets` 中提供 `POSTGRES_PASSWORD`、`AI_DB_PASSWORD` 和 `APP_DB_PASSWORD`；`env_file` 只注入容器环境，不替代 `${...}` 插值。三个密码必须互不相同，且不提交到仓库。
- `POSTGRES_PASSWORD` 属于数据库初始化超级用户（`chronoflow_admin`），只用于建库、`db-init`、迁移和授权，不再交给业务进程。Java 使用 `chronoflow_app`、Python AI 使用 `chronoflow_ai` 两个受限运行角色，密码分别由 `APP_DB_PASSWORD` 和 `AI_DB_PASSWORD` 注入；AI 角色还通过 `PGPASSWORD` 传入密码，避免密码中的 URL 保留字符改变连接解析。角色初始化由 `psql` 从容器环境读取密码，避免放入进程参数。环境变量和数据库日志仍需限制访问，首次建库和角色授权由数据库所有者执行。
- Python 与 Java 容器都以固定 UID/GID `10001` 的非 root 用户运行。Python 只挂载本域名的证书副本（宿主机目录默认 `/opt/chronoflow/certs/chronocloud.top`，可用 `AI_TLS_CERT_DIR` 覆盖），不再挂载整个 `/etc/letsencrypt`；证书目录和私钥必须对该组可读（`root:10001`、`0640`）。
- 证书路径、Nginx 站点根目录、静态文件与数据库持久卷以服务器当前配置为准。不要打印、复制到日志或提交真实密钥。
- AI 上游使用 `chronocloud.top` 证书，Nginx 校验其域名和证书链；服务器需提供 `/etc/ssl/certs/ca-certificates.crt`，并确保证书续期后上游加载新证书。域名或系统信任库路径变化时须同步调整配置并验证 AI 路由。

### 控制台安全响应头

`/console/` 渲染受监管数据（账号、实名状态、审计）。`nginx.conf` 已为其设置：

```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=()
Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none';
                         frame-ancestors 'none'; base-uri 'self'; form-action 'self'
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

控制台是纯静态构建产物（无内联脚本），因此可以使用较严格的 CSP。若将来引入内联脚本或第三方字体/CDN，需同步调整 `script-src` / `style-src` / `font-src`，否则会被浏览器拦截。`/console/assets/` 带 hash 的文件为 `immutable` 长缓存，`index.html` 为 `no-cache`，发布新构建后无需用户手动清缓存。

## 数据保留、日志与备份

- Java 生产环境必须设置 `CHRONOFLOW_RETENTION_ENABLED=true`：组织反馈和部门审计默认保留 24 个月，平台审计默认保留 12 个月，到期由批量清理任务删除；保留月数、批次和执行间隔分别通过 `CHRONOFLOW_RETENTION_*` 配置。发布后应检查容器环境变量和任务日志，确认清理任务实际在运行。
- `AVATAR_CLEANUP_ENABLED`、`ATTACHMENT_CLEANUP_ENABLED` 必须保持开启，否则删除账号或删除日程/待办后，对象存储中的头像和附件不会真正清除。
- Nginx 网络访问日志和错误日志至少保留六个月，模板见 `infra/hangzhou/nginx-logrotate.conf`（日轮转、保留 190 份）；Compose 为容器日志配置了 json-file 的 `max-size`/`max-file` 上限。需要更长的安全事件留存时，应投递到受控的集中日志系统，不能依赖无限增长的容器日志文件。
- 数据库备份必须存放在受限位置、按明确的保留周期清理，并限制读取和下载权限；从备份恢复后，应重新处理恢复数据中已经请求删除且不应重新启用的个人信息。备份保留期和恢复演练纳入发布与运维记录。

## 首个管理员

只有在确认 `admin_accounts` 为空、确需初始化时，才通过受控数据库操作创建首个 `super_admin`。密码使用至少 12 个字符的随机值，保存在权限受限的凭据管理位置；生成符合现有 `PasswordHash` 实现的 `pbkdf2_sha256$600000$<salt-hex>$<digest-hex>` 哈希，盐使用随机字节。不要在仓库、命令历史或日志中留下明文密码。登录后通过平台管理接口创建后续管理员；已有管理员时不要重复初始化。

## 发布流程

1. 明确目标版本和回滚版本，确认工作区、服务器配置及接口兼容；执行 [开发与测试](development.md) 中适用检查（前端可直接 `npm run verify`）。
2. 对当前数据库执行一致性备份，保存现有 Compose、Nginx 配置、环境文件的受保护副本和旧镜像；在隔离环境验证备份可读和恢复方案。记录备份位置与保留期限。
3. 更新服务代码和镜像。新建空数据库时，使用 `db-init` 执行首版结构初始化，再运行 `app-db-setup` 和 `ai-db-setup` 创建两个受限运行角色。已有数据库不要执行初始化，而是先按 `database/migrations/` 的增量脚本升级结构，再运行 `app-db-setup`；该脚本可重复执行并会拒绝已被放宽的授权。
4. 镜像必须来自已提交版本：执行 `scripts/build-release-images.sh`，用 git SHA 打标签并生成 `dist/release/images-*.txt` 发布清单（含镜像摘要）。部署时通过 `AI_IMAGE`、`BUSINESS_IMAGE` 引用清单中的标签或摘要，不要依赖可变的固定标签。
5. 准备 Python 容器使用的证书副本：`/opt/chronoflow/certs/chronocloud.top/` 下的 `fullchain.pem` 与 `privkey.pem` 由 certbot 续期 deploy hook 从 `/etc/letsencrypt/live/chronocloud.top/` 复制，并设置为 `root:10001`、`0640`。首次部署、续期和重新部署后都要确认容器内 `10001` 用户可读，否则 Python 服务会因无法读取私钥而启动失败。Nginx 继续直接使用 `/etc/letsencrypt`。示例 hook（路径与域名按实际部署核对）：

   ```bash
   # /etc/letsencrypt/renewal-hooks/deploy/chronoflow-ai-cert.sh
   install -d -m 0750 -o root -g 10001 /opt/chronoflow/certs/chronocloud.top
   install -m 0640 -o root -g 10001 \
     /etc/letsencrypt/live/chronocloud.top/fullchain.pem \
     /etc/letsencrypt/live/chronocloud.top/privkey.pem \
     /opt/chronoflow/certs/chronocloud.top/
   cd /opt/chronoflow/infra && docker compose restart api
   ```

   uvicorn 在启动时读取证书，因此续期后必须重启 `api` 容器；hook 中的重启命令需与实际部署目录、compose 环境文件一致，并在首次续期演练中验证。
6. 对 Nginx 变更执行 `nginx -t`，验证通过后再重新加载；检查 TLS、`/api/`、`/console/` 安全响应头与旧客户端路径。部署后台时同时发布 `app/frontend/admin` 的构建产物到 Nginx 实际配置的 `/console/` 目录。
7. 检查容器状态、服务日志和公开 `/api/health`、`/api/ready`、`/api/app/version`；确认 Java 连接用户为 `chronoflow_app`，并抽查未认证接口、受限接口和权限拒绝行为。只有经授权且测试数据明确时才进行短信、邮箱、OSS、认证或模型服务端端到端操作。

例如，从服务器的部署目录执行以下检查（文件名和目录需先与服务器实际情况核对）：

```bash
cd /opt/chronoflow/infra
docker compose --env-file .env.hangzhou-mobile-api --env-file .env.hangzhou-ai \
  --env-file .compose-secrets -f hangzhou/compose.yaml ps
nginx -t
curl -fsS https://chronocloud.top/api/health
curl -fsS https://chronocloud.top/api/ready
curl -fsS 'https://chronocloud.top/api/app/version?platform=android'
curl -fsSI https://chronocloud.top/console/ | grep -i -E 'content-security|x-frame|strict-transport'
```

仅对全新空数据库，在确认目标环境和插值参数后使用 `--profile db-admin` 运行 `db-init`；AI 授权使用同一 profile 的 `ai-db-setup`。`ai-db-setup` 修改数据库权限和密码，并在事务中检查已有角色属性、角色成员关系及 public 表和序列的多余权限；发现问题会回滚并报错，需要管理员审查既有授权（包括 PUBLIC 授权）后再运行。该检查不能替代对其他 schema、函数和未来授权变更的持续审计。生产 AI 默认关闭；开启前先确认产品、模型与安全配置。

## 数据库角色与权限

- 初始化超级用户（`POSTGRES_USER`）拥有 schema，并保留 DDL、`db-init` 和授权能力；业务服务不得使用该账号，也不要把它的密码写入 Java/Python 环境。
- `database/scripts/provision-app-role.sql` 创建/更新 `chronoflow_app`：业务表 `SELECT/INSERT/UPDATE/DELETE`、对应序列 `USAGE/SELECT`，AI 会话表仅允许删除自身行所需的 `DELETE` 与最小列读取；显式拒绝 DDL、`TRUNCATE`、角色管理、对象所有权和允许列表之外的授权（包括 `PUBLIC` 授权）。`database/scripts/provision-ai-role.sql` 同理约束 AI 角色。
- 已有数据库的升级顺序：备份 → 结构增量迁移 → `docker compose --profile db-admin run --rm app-db-setup` → 在 `.env.hangzhou-mobile-api` 增加 `APP_DB_PASSWORD` → 重启 `java-api`。若先改环境再授权，Java 会因登录失败或权限不足启动/请求失败。
- `chronoflow_app` 的业务表授权按当前 `public` 表自动生成；新增业务表后必须重新运行 `app-db-setup`（或 `provision-app-role.sql`），否则新表会以权限拒绝的形式暴露。`audit_logs`、`department_audits`、`admin_audits` 只授予 `SELECT/INSERT`，运行角色不能改写或删除审计；AI 会话表只授予删除自身行所需的权限。
- 权限验证（在隔离副本或维护窗口内）：以业务角色连接后执行 `SELECT current_user`（应为 `chronoflow_app`）、插入并更新一条日程、`CREATE TABLE public.x (id int)`（必须失败）、`SELECT * FROM public.chat_messages`（必须失败）。`scripts/test-app-db-role.sh` 在一次性容器中自动执行同类检查。
- 回滚：`DROP OWNED BY chronoflow_app`（或撤销授权并 `ALTER ROLE chronoflow_app NOLOGIN`），再把 `SPRING_DATASOURCE_USERNAME/PASSWORD` 指回上一组已验证凭据；不要在业务角色上临时 `GRANT ALL`。

## 附件存储与清理

个人日程/待办附件与头像共用私有 OSS 桶，对象前缀为 `attachments/staging/`（预签名上传）和 `attachments/users/`（最终对象）。客户端直传不走 Java multipart，也不经过 Nginx 请求体限制；桶必须保持私有，读取一律使用短期签名地址。部署顺序为：数据库迁移 → 后端 → 移动端；新移动端使用旧后端时附件接口返回 404。

`infra/hangzhou/.env.hangzhou-mobile-api`（参考 `java.env.example`）需配置：
- `ATTACHMENT_UPLOAD_URL_TTL_SECONDS=300`、`ATTACHMENT_READ_URL_TTL_SECONDS=900`
- `ATTACHMENT_MAX_BYTES=15728640`、`ATTACHMENT_MAX_ACTIVE_UPLOADS=20`
- `ATTACHMENT_ORPHAN_HOURS=24`、`ATTACHMENT_CLEANUP_GRACE_SECONDS=60`
- `ATTACHMENT_CLEANUP_ENABLED=true`（生产 compose 已显式设置）、`ATTACHMENT_CLEANUP_INTERVAL_MS=300000`、`ATTACHMENT_CLEANUP_LEASE_SECONDS=300`、`ATTACHMENT_CLEANUP_BATCH=100`

升级已有数据库时按顺序执行迁移、重跑 `app-db-setup`（使 `chronoflow_app` 获得新表权限），再重启 `java-api`。附件清理关闭时，删除日程/待办或注销账号只会留下待清理记录，OSS 对象不会消失。

## AI 流式超时预算

`infra/hangzhou/nginx.conf` 的 AI 路由与模型配置必须作为一个整体调整：

| 环节 | 配置 | 预算 |
| --- | --- | --- |
| 模型单次调用 | `QWEN_TIMEOUT_SECONDS` | 120s |
| 模型重试 | `QWEN_MAX_RETRIES` | 2 次，最坏 3 x 120s = 360s |
| Nginx 连接上游 | `proxy_connect_timeout` | 10s |
| Nginx 向客户端发送 | `proxy_send_timeout` | 60s |
| Nginx 读取上游 | `proxy_read_timeout` | 400s（360s + 40s 余量） |
| 流式心跳 | Python SSE 注释帧 | 每 15s 一次 |
| 移动端空闲超时 | `CHAT_STREAM_IDLE_TIMEOUT_MS` | 150s |

Nginx 对 AI 路由关闭 `proxy_buffering`，用 `upstream chronoflow_ai` 复用连接（`keepalive 16`、HTTP/1.1 且清空 `Connection`）。流式期间只要 Python 保持发送心跳，`proxy_read_timeout` 不会触发；400s 只约束“上游完全无数据”的异常情况。修改模型超时或重试次数时，必须同步修改 Nginx 预算、`infra/hangzhou/python.env.example` 的注释和本表，并重新执行 `nginx -t`。

Python 侧需要保持或补充以下行为（应用代码，不在基础设施配置内）：等待模型期间每 15s 输出一次 SSE 注释帧（例如 `: heartbeat

`）；客户端断开时取消上游模型请求并释放会话租约；心跳帧不得改变现有事件名或客户端解析语义。移动端解析器需忽略注释帧。

## 重建镜像的前置条件

构建前在目标环境确认基础镜像和依赖源可访问。Python 镜像按 `requirements.lock` 安装并校验哈希，优先使用阿里云 PyPI 镜像、回退 PyPI；镜像源滞后时仍需能访问 PyPI，或在可信机器按锁文件导入制品。此前有杭州服务器无法直连 Docker Hub 的记录，当前网络状态需重新验证；必要时使用经批准的镜像源，或在可信机器上保存并导入基础镜像。不要仅凭镜像时间与源码时间判断镜像内容；应根据版本标识、构建记录或镜像摘要核实。

## 镜像版本、摘要与回滚

- `app/backend/python/Dockerfile` 和 `app/backend/java/Dockerfile` 的基础镜像按 digest 固定，并通过 `APP_VERSION`、`GIT_SHA` 构建参数写入 OCI 标签。更新基础镜像或依赖锁时，必须同时更新 Dockerfile 中的 digest 并在隔离环境重新构建、启动和验证健康检查。
- 发布：在已提交、干净的工作区执行 `scripts/build-release-images.sh [版本]`。脚本为两个镜像打 `<版本>` 与 `sha-<12 位 SHA>` 标签，把 git SHA、镜像 ID、摘要和基础镜像 digest 写入 `dist/release/images-*.txt`。`PUSH=1` 时推送并记录仓库摘要；工作区有未提交修改时默认拒绝构建。
- 部署：`AI_IMAGE` 和 `BUSINESS_IMAGE` 指向发布清单中的完整镜像引用（标签或 `@sha256:` 摘要）。`infra/hangzhou/compose.yaml` 中的 `chronoflow-ai:1.0.0`、`chronoflow-business:1.0.0` 只是本地构建默认值，不能作为生产版本标识。
- 回滚：取上一次发布清单中的摘要，设置 `AI_IMAGE`/`BUSINESS_IMAGE` 后 `docker compose up -d`，再按发布流程检查健康与权限。摘要不可变，标签可变，回滚记录应保存摘要而不是仅保存标签。

## 日志与敏感数据

AI 对话、流式请求、数据库就绪检查及租约释放失败仅记录异常类型和必要的用户标识，不输出异常正文或堆栈；头像回滚清理也不记录第三方异常正文。用户标识和其他服务日志仍须按敏感数据管理，并限制访问、配置保留期。杭州 Nginx 的访问日志省略查询字符串；错误日志、上游服务、第三方库和其他代理仍需单独检查，路径和用户标识也可能是敏感数据。旧版 `18443` 入口对响应设置 `no-store`。

## 回滚和排障

- 应用回滚：恢复已验证的旧镜像摘要（`AI_IMAGE`/`BUSINESS_IMAGE` 指向上一次发布清单中的摘要）及对应 Compose 和必要配置，再检查服务健康、权限和关键路径。不要把恢复数据库作为默认应用回滚步骤。
- 权限拒绝（`permission denied for table ...`）：确认 Java 实际连接用户（`SELECT current_user`），再按 `database/scripts/provision-app-role.sql` 的允许列表补齐并复跑脚本。不要在运行角色上直接 `GRANT ALL`，也不要改回初始化超级用户。
- Nginx 故障：先检查 `nginx -t`、证书、上游监听端口与日志；恢复前一份已验证配置后重载。
- `/ready` 失败：检查数据库连接、权限、首版表结构及服务日志；`/health` 仅说明进程存活。
- AI 请求不可用：确认前后端开关、模型凭据、Python `/ready` 和网关路由；既有会话并发生成返回 409 属预期行为。
- 账号注销后的头像仍存在：检查 `AVATAR_CLEANUP_ENABLED`、对象存储权限及 `avatar_object_cleanups` 中的重试任务；注销响应不等待对象存储删除完成。不要在日志或工单中暴露完整对象地址。
- 附件对象未删除或上传后一直占用空间：检查 `ATTACHMENT_CLEANUP_ENABLED`、`attachment_object_cleanups` 的重试任务，以及未绑定附件是否超过 `ATTACHMENT_ORPHAN_HOURS`；同时确认 `chronoflow_app` 已获得附件表的 DML 和序列权限。
- 客户端提示「短信发送失败」：先直接调用接口确认状态码。`429 {"detail":"请稍后再获取验证码"}` 表示触发了频率限制而非服务故障，等待冷却后重试；只有 5xx 才是服务商或服务端问题。
- 客户端完全无法联网：确认 `app/frontend/mobile/.env.production` 的 `EXPO_PUBLIC_API_URL` 可达（当前为 `https://chronocloud.top:18443`，即兼容入口）。该地址在构建时被内联，改配置后必须**重新构建 APK**，改 `.env` 对已安装的 release 包无效。

## 生产安全配置

杭州 Compose 对 Java 和 Python 都强制设置 `APP_ENV=production`，两个服务仅接受 `development`、`test` 或 `production`，并在生产环境检查 JWT 密钥；Java 启用 Spring `production` profile 时也必须设置 `APP_ENV=production`，否则会拒绝启动，防止开发验证码误用于生产。Python 还要求 CORS 来源为明确的 HTTPS 来源（不含路径、凭据、查询参数或通配符）；开发环境的 HTTP 默认值不能用于生产。上线前必须配置独立强随机密钥，并验证实际环境变量及受限数据库角色。两个容器均以 UID/GID `10001` 运行，宿主机挂载目录必须只授予该组必要权限；不要通过 `--user 0` 或放宽为 `0777` 规避权限问题。Nginx 的缓存策略在服务器层统一设置，避免覆盖控制台和 API 的安全响应头。

## 高德地图代理

移动端地图 JS API 需要服务端安全代理。参考 `infra/hangzhou/amap-location.conf.example`，在服务器创建 `/etc/nginx/chronoflow-amap.conf` 并将安全密钥保存在该文件中，限制文件权限为 root 可读；不要将实际密钥提交到仓库。根据服务器 DNS 配置调整 resolver，并确认上游 TLS 校验、访问限制与日志不会泄露密钥。配置完成后执行 `nginx -t` 并平滑重载。客户端将 `EXPO_PUBLIC_AMAP_SERVICE_HOST` 设置为 HTTPS 域名加 `/_AMapService`，`EXPO_PUBLIC_AMAP_KEY` 设置为 Web 端 JS API Key；安全密钥不得放入客户端。

### 租户管理员身份迁移

部署支持个人账号申领租户管理员身份的后端前，对已有数据库执行 `database/migrations/20261216_tenant_administrator_identities.sql`，然后重新运行 `database/scripts/provision-app-role.sql` 使业务账号获得新表与序列权限。迁移只新增身份表，不会自动转换或提升已有的租户、部门或成员；已有旧模式租户继续沿用原有账号模式。升级后原先创建组织时传入的一级部门和主管理员参数不再创建部门，管理端须同步改为先建空租户、创建待申领的租户管理员身份，再由申领后的管理员创建一级部门。
