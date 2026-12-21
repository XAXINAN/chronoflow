# 部署与运维

本文描述仓库中的杭州部署配置，不表示当前服务器已运行本工作区版本。上线前核对实际服务器配置、镜像、证书、域名、数据库和最近一次变更记录；生产数据和密钥由服务器持有，不放入仓库。

## 文档交付范围

仓库根目录的 `docs/`、`scripts/` 和 `.github/workflows/` 不保证包含在推送到远端的源码范围内；远端读者可能只看到 `app/`、`database/`、`infra/` 和根 `README.md`，此时各模块 README 中的 `docs/` 链接不可用。交付时按以下规则处理：

- 发布版本必须同时交付 `docs/`（产品需求说明、技术需求说明、技术需求分析、技术设计分析、接口约定、开发与测试、部署与运维、敏感数据加密设计），并与源码使用同一 `git_sha`；不要只交付源码目录。
- 只读源码导出包或镜像构建上下文不包含 `docs/`，因此模块 README 的链接需要以随版本交付的文档包为准；无法确认文档版本时，不要依据旧文档执行迁移或发布。
- 核对命令：`git ls-files docs scripts .github | wc -l` 与目标版本一致，且 `git describe --tags --always` 和部署清单中的 `git_sha` 相同。

## 环境和配置

- 入口：`infra/hangzhou/compose.yaml`；服务包括 PostgreSQL、业务后端 `java-api`、快捷识别 `api`，以及 `db-admin` profile 下的 `db-init`、`app-db-setup` 和 `ai-db-setup`。业务后端镜像以 `app/backend`（Maven reactor）为构建上下文并使用 `server/Dockerfile`；AI 模块以 `app/backend/ai` 为构建上下文并使用其 `.dockerignore`。`app/backend/.dockerignore` 排除构建产物、测试、环境文件、凭据与 `ai/` 模块。
- Java 在本机默认仅监听回环地址；镜像通过 `SERVER_ADDRESS=0.0.0.0` 监听容器网络，杭州 Compose 的宿主机端口仍只绑定回环地址。自行覆盖该变量时需确认代理和健康检查仍可连接。
- 路由：HTTP 重定向及上游 Host 使用固定域名 `chronocloud.top`；若部署域名变更，应同步调整证书、Nginx 和客户端配置。`infra/hangzhou/nginx.conf` 中，`/api/ai/*` 转发 Python，其他 `/api/*` 转发 Java。旧客户端 `18443` 兼容入口也在该配置中。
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

- `AVATAR_CLEANUP_ENABLED`、`ATTACHMENT_CLEANUP_ENABLED` 必须保持开启，否则删除账号或删除日程/待办后，对象存储中的头像和附件不会真正清除。
- Nginx 网络访问日志和错误日志至少保留六个月，模板见 `infra/hangzhou/nginx-logrotate.conf`（日轮转、保留 190 份）；Compose 为容器日志配置了 json-file 的 `max-size`/`max-file` 上限。需要更长的安全事件留存时，应投递到受控的集中日志系统，不能依赖无限增长的容器日志文件。
- 数据库持久卷、快照和备份应启用经核实的静态加密，备份必须存放在受限位置、按明确的保留周期清理，并限制读取和下载权限；从备份恢复后，应重新处理恢复数据中已经请求删除且不应重新启用的个人信息。将数据库备份和所有历史版本的加密、索引密钥分开保管，并定期在隔离环境演练恢复。仓库内的 Docker 卷配置本身不证明宿主磁盘或备份已经加密。
- 仓库中的 PostgreSQL Compose 连接未配置 TLS；`database/scripts/audit-sensitive-storage.sql` 中的 `pg_stat_ssl` 只检查运行该脚本的连接。若数据库跨主机或跨不可信网络，先部署 PostgreSQL TLS 证书和客户端信任链，再让 Java 与 Python 使用验证主机名的连接配置并分别验证；仅把连接参数改为要求 TLS 而不配置服务端证书会造成服务不可用。

### 加密备份和恢复演练

`scripts/backup-postgres-encrypted.sh` 将 `pg_dump` 的 custom 格式直接通过 GnuPG 加密后写入目标文件，不落地未加密的数据库转储。它要求预先在可信渠道核验并导入收件人的完整主密钥指纹；使用单一指定收件人，忽略 GnuPG 配置文件中额外的默认收件人。备份私钥和应用数据密钥必须与备份分开保管，丢失任一必需密钥都可能使恢复失败。

在已确认目标的主机上，由受限运维环境提供 `PGHOST`、`PGPORT`、`PGUSER`、`PGDATABASE` 和权限受限的 `PGPASSFILE`，以及备份路径和已核验的完整主密钥指纹，然后执行：

```bash
./scripts/backup-postgres-encrypted.sh "$BACKUP_RECIPIENT_FINGERPRINT" "$BACKUP_OUTPUT_FILE"
```

数据库运行在本机 Docker 容器中时，也可使用 `./scripts/backup-container-postgres-encrypted.sh <容器名> "$BACKUP_RECIPIENT_FINGERPRINT" "$BACKUP_OUTPUT_FILE"`。该命令使用本机 Docker socket，在指定容器内通过本地 Unix socket 备份其 `POSTGRES_DB`；执行前必须核对容器及数据库身份，运行账号需要 Docker 访问权限。它忽略 Docker 远程上下文，不会自动安排备份、清理或异地复制。

远程 PostgreSQL 连接必须提供 `PGSSLMODE=verify-full` 和可验证服务器主机名的证书信任链；本机回环或本地 Unix socket 由操作员核实信任边界。脚本拒绝覆盖已有文件、未经核验的指纹和部分转储，备份文件默认仅当前用户可读。密钥指纹不是私钥；不要在命令行、日志或聊天中放入数据库密码、私钥或应用密钥。备份可能含其他明文元数据，必须一直按敏感数据处理。

恢复前准备**独立空测试数据库**和受保护的临时目录，先完整解密并核验退出状态，再对明文转储执行 `pg_restore --single-transaction`；不能把解密失败的流直接当作已验证备份。临时目录必须位于经批准的加密存储，权限仅恢复操作员可读，演练后按当地策略清理；保留与备份对应的数据加密、联系人索引、实名认证及 JWT 密钥版本。验证账户登录、日程和待办读取、`database/scripts/audit-sensitive-storage.sql` 的计数及相应对象存储恢复；生产恢复前另行核对目标和删除请求。脚本的故障路径可用 `./scripts/test-encrypted-backup.sh` 检查，它不连接真实数据库。

隔离演练示例：操作员先设置 `BACKUP_INPUT_FILE`、位于已核实加密存储上的 `RESTORE_TEMP_DIR`、独立空库名 `RESTORE_DATABASE`，以及指向隔离数据库实例的 libpq 连接配置。使用受控渠道解锁 GnuPG 私钥；执行前再次核对目标实例和库名。以下命令由具备建表权限的演练账号执行，任何一步失败都要停止，不能继续使用残缺文件：

```bash
set -e
umask 077
RESTORE_DUMP=$(mktemp "$RESTORE_TEMP_DIR/chronoflow-restore.XXXXXXXX")
gpg --batch --decrypt "$BACKUP_INPUT_FILE" > "$RESTORE_DUMP"
pg_restore --list "$RESTORE_DUMP" > /dev/null
pg_restore --exit-on-error --single-transaction --no-owner --no-privileges \
  --dbname="$RESTORE_DATABASE" "$RESTORE_DUMP"
psql -X -v ON_ERROR_STOP=1 --dbname="$RESTORE_DATABASE" \
  -f database/scripts/audit-sensitive-storage.sql
```

逐条检查审计的违规计数及约束定义；该脚本即使发现非零计数也不会自动让 `psql` 失败。演练结束后按加密存储的清理策略处理 `RESTORE_DUMP` 和测试数据库。这里的 `--no-owner --no-privileges` 是为避免把生产权限带入隔离环境，不能证明生产角色和授权已恢复；正式恢复必须另行重建并核验角色、权限及密钥。`pg_dump` 单库备份也不包含 PostgreSQL 集群级角色、表空间和配置，需按环境独立备份或重建；对象存储内容同样需要单独的备份与恢复方案。

## 敏感数据与时纪号升级

这组升级需要维护窗口，不能按文件名将所有 SQL 一次性连续执行：`20261223_seal_sensitive_data.sql` 只有在两个 Java 数据迁移都成功后才能执行。旧版服务无法读写加密后的数据，不能与新版并行写入。

1. 核对目标数据库与版本；停止所有 Java 旧版实例及其写入入口，停止相关后台任务，必要时暂停 AI 服务以避免维护期间阻塞。确认无旧版写入者，准备一致性备份，在隔离副本验证恢复。安全备份原配置、旧镜像及现有密钥，并准备独立的 `SENSITIVE_DATA_ACTIVE_KEY`、`SENSITIVE_DATA_KEYS` 和 `SENSITIVE_CONTACT_INDEX_KEY`；数据库与密钥应分开保管。
2. 以数据库所有者依次执行 `20261220_sensitive_record_payloads.sql`、`20261221_chronoflow_numbers.sql`、`20261222_contact_encryption_storage.sql`。时纪号脚本为已有账号分配唯一的 8 位数字；设置唯一索引并启用一年修改规则。重跑 `database/scripts/provision-app-role.sql`，让受限业务角色获得新增表的 DML 权限。
3. 以新版 Java 镜像、与应用相同的加密及索引密钥和可访问目标数据库的业务角色执行 `SensitiveRecordMigration`，成功后执行 `SensitiveContactMigration`。容器示例：

   ```bash
   docker compose -f infra/hangzhou/compose.yaml run --rm --no-deps --entrypoint java java-api \
     -Dloader.main=com.chronocloud.chronoflow.common.security.SensitiveRecordMigration \
     -cp /app/app.jar org.springframework.boot.loader.launch.PropertiesLauncher
   docker compose -f infra/hangzhou/compose.yaml run --rm --no-deps --entrypoint java java-api \
     -Dloader.main=com.chronocloud.chronoflow.common.security.SensitiveContactMigration \
     -cp /app/app.jar org.springframework.boot.loader.launch.PropertiesLauncher
   ```

   根据实际部署目录传入原有 Compose `--env-file` 参数，并确保所选镜像是新版本。密钥通过受保护的环境注入，不要写在命令行。两个迁移各在单个事务中持有表锁；第二个失败时第一个可能已经提交，应保持停机、修复原因后重跑，而不是启动旧服务。迁移会清除历史短信出库 `last_error` 内容。
4. 两个迁移均成功后，数据库所有者执行 `20261223_seal_sensitive_data.sql`，阻止新明文写入；再执行 `database/scripts/audit-sensitive-storage.sql`，检查所有违规计数为零。随后执行 `20261224_architecture_hardening.sql`（迁移台账、令牌版本表、JSONB、索引、附件复合外键和严格密文约束），再核对 `schema_migrations` 与结构；重新运行两个 Java 迁移还会验证现有密文及联系人索引；这些操作不能代替对备份、密钥、磁盘和旧快照的核查。`20261225_number_claims.sql` 属于时纪号大小写与保留期变更，需在停写后按文末“时纪号大小写与保留期迁移”执行并重跑 `app-db-setup`。
5. 启动新版服务，使用授权的测试账号验证登录、资料和时纪号、邮箱与手机号绑定、日程和待办读写、后台号码搜索以及附件上传。确认服务和权限正常后恢复入口。新客户端和新服务端应一起发布；旧客户端仍可使用旧接口，但看不到时纪号界面。

回滚前必须停止写入并保存当前加密数据库快照及所有密钥。旧版应用不能读取已加密字段；回退到旧版需要恢复迁移前备份，**会丢失备份后产生的更改**，应先评估和处理这些更改。不要直接启动旧镜像对已迁移数据库写入。数据密钥和联系人索引密钥的轮换、备份恢复要求见 [敏感数据加密说明](data-encryption-plan.md)。

## 首个管理员

只有在确认 `admin_accounts` 为空、确需初始化时，才通过受控数据库操作创建首个 `super_admin`。密码使用至少 12 个字符的随机值，保存在权限受限的凭据管理位置；生成符合现有 `PasswordHash` 实现的 `pbkdf2_sha256$600000$<salt-hex>$<digest-hex>` 哈希，盐使用随机字节。不要在仓库、命令历史或日志中留下明文密码。登录后通过平台管理接口创建后续管理员；已有管理员时不要重复初始化。

## 发布流程

1. 明确目标版本和回滚版本，确认工作区、服务器配置及接口兼容；执行 [开发与测试](development.md) 中适用检查（前端可直接 `npm run verify`）。
2. 对当前数据库执行一致性备份，保存现有 Compose、Nginx 配置、环境文件的受保护副本和旧镜像；在隔离环境验证备份可读和恢复方案。记录备份位置与保留期限。
3. 更新服务代码和镜像。新建空数据库时，使用 `db-init` 执行首版结构初始化（只执行一次，不要随后重放迁移文件），再运行 `app-db-setup` 和 `ai-db-setup` 创建两个受限运行角色。已有数据库不要执行初始化，而是先按 `database/migrations/` 中尚未记录在 `schema_migrations` 的版本升级结构，再运行 `app-db-setup` 和 `ai-db-setup`；脚本可重复执行并会拒绝已被放宽的授权。`ai-db-setup` 现在会授予 `user_token_versions(user_id, version)` 的只读权限。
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

运维记录清理默认在杭州 Compose 中显式开启（`RETENTION_CLEANUP_ENABLED=true`），只清理过期事件幂等记录、已发送/失败的短信出库、过期验证码/尝试记录和过期撤销令牌，不触碰审计、用户内容或备份；保留期由 `EVENT_BATCH_RETENTION_HOURS`、`SMS_OUTBOX_RETENTION_DAYS`、`VERIFICATION_RETENTION_DAYS` 控制，按 `RETENTION_BATCH_SIZE` 分批执行。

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

仅对全新空数据库，在确认目标环境和插值参数后使用 `--profile db-admin` 运行 `db-init`；AI 授权使用同一 profile 的 `ai-db-setup`。`ai-db-setup` 修改数据库权限和密码，并在事务中检查已有角色属性、角色成员关系及 public 表和序列的多余权限；发现问题会回滚并报错，需要管理员审查既有授权（包括 PUBLIC 授权）后再运行。该检查不能替代对其他 schema、函数和未来授权变更的持续审计。

## 数据库角色与权限

- 初始化超级用户（`POSTGRES_USER`）拥有 schema，并保留 DDL、`db-init` 和授权能力；业务服务不得使用该账号，也不要把它的密码写入 Java/Python 环境。
- `database/scripts/provision-app-role.sql` 创建/更新 `chronoflow_app`：业务表 `SELECT/INSERT/UPDATE/DELETE`、对应序列 `USAGE/SELECT`；显式拒绝 DDL、`TRUNCATE`、角色管理、对象所有权和允许列表之外的授权（包括 `PUBLIC` 授权）。`database/scripts/provision-ai-role.sql` 同理约束 AI 角色。
- 已有数据库的升级顺序：备份 → 结构增量迁移 → `docker compose --profile db-admin run --rm app-db-setup` → 在 `.env.hangzhou-mobile-api` 增加 `APP_DB_PASSWORD` → 重启 `java-api`。若先改环境再授权，Java 会因登录失败或权限不足启动/请求失败。
- `chronoflow_app` 的业务表授权按当前 `public` 表自动生成；新增业务表后必须重新运行 `app-db-setup`（或 `provision-app-role.sql`），否则新表会以权限拒绝的形式暴露。`audit_logs`、`admin_audits` 只授予 `SELECT/INSERT`，运行角色不能改写或删除审计。
- 权限验证（在隔离副本或维护窗口内）：以业务角色连接后执行 `SELECT current_user`（应为 `chronoflow_app`）、插入并更新一条日程、`CREATE TABLE public.x (id int)`（必须失败）。`scripts/test-app-db-role.sh` 在一次性容器中自动执行同类检查。
- 回滚：`DROP OWNED BY chronoflow_app`（或撤销授权并 `ALTER ROLE chronoflow_app NOLOGIN`），再把 `SPRING_DATASOURCE_USERNAME/PASSWORD` 指回上一组已验证凭据；不要在业务角色上临时 `GRANT ALL`。

## 附件存储与清理

个人日程/待办附件与头像共用私有 OSS 桶，对象前缀为 `attachments/staging/`（预签名上传）和 `attachments/users/`（最终对象）。客户端直传不走 Java multipart，也不经过 Nginx 请求体限制；桶必须保持私有，读取一律使用短期签名地址。部署顺序为：数据库迁移 → 后端 → 移动端；新移动端使用旧后端时附件接口返回 404。

新头像和附件的 staging 上传及最终对象显式请求 OSS 服务端加密；默认 `OSS_SERVER_SIDE_ENCRYPTION=AES256` 使用 OSS 管理的密钥。若桶要求 KMS，应将其配置为 `KMS` 并按实际需要配置 `OSS_SERVER_SIDE_ENCRYPTION_KEY_ID`；对象级设置可能覆盖桶默认设置，部署前必须核对。OSS CORS 必须允许签名返回的 `x-oss-server-side-encryption` 和可选的 `x-oss-server-side-encryption-key-id` 请求头。OSS 默认加密设置不会追溯加密已存在的对象，历史对象需先盘点并按供应商流程单独处理；复制覆盖可能影响版本、元数据和并发上传，应在隔离桶演练。参见 [阿里云 OSS 服务端加密](https://www.alibabacloud.com/help/en/oss/user-guide/server-side-encryption-8)及 [CopyObject](https://www.alibabacloud.com/help/en/oss/developer-reference/copyobject)。

`infra/hangzhou/.env.hangzhou-mobile-api`（参考 `java.env.example`）需配置：
- `ATTACHMENT_UPLOAD_URL_TTL_SECONDS=300`、`ATTACHMENT_READ_URL_TTL_SECONDS=900`
- `ATTACHMENT_MAX_BYTES=15728640`、`ATTACHMENT_MAX_ACTIVE_UPLOADS=20`
- `ATTACHMENT_ORPHAN_HOURS=24`、`ATTACHMENT_CLEANUP_GRACE_SECONDS=60`
- `ATTACHMENT_CLEANUP_ENABLED=true`（生产 compose 已显式设置）、`ATTACHMENT_CLEANUP_INTERVAL_MS=300000`、`ATTACHMENT_CLEANUP_LEASE_SECONDS=300`、`ATTACHMENT_CLEANUP_BATCH=100`

升级已有数据库时按顺序执行迁移、重跑 `app-db-setup`（使 `chronoflow_app` 获得新表权限），再重启 `java-api`。附件清理关闭时，删除日程/待办或注销账号只会留下待清理记录，OSS 对象不会消失。

## 重建镜像的前置条件

构建前在目标环境确认基础镜像和依赖源可访问。Python 镜像按 `requirements.lock` 安装并校验哈希，优先使用阿里云 PyPI 镜像、回退 PyPI；镜像源滞后时仍需能访问 PyPI，或在可信机器按锁文件导入制品。此前有杭州服务器无法直连 Docker Hub 的记录，当前网络状态需重新验证；必要时使用经批准的镜像源，或在可信机器上保存并导入基础镜像。不要仅凭镜像时间与源码时间判断镜像内容；应根据版本标识、构建记录或镜像摘要核实。

## 镜像版本、摘要与回滚

- `app/backend/ai/Dockerfile` 和 `app/backend/server/Dockerfile` 的基础镜像按 digest 固定，并通过 `APP_VERSION`、`GIT_SHA` 构建参数写入 OCI 标签。更新基础镜像或依赖锁时，必须同时更新 Dockerfile 中的 digest 并在隔离环境重新构建、启动和验证健康检查。
- 发布：在已提交、干净的工作区执行 `scripts/build-release-images.sh [版本]`。脚本为两个镜像打 `<版本>` 与 `sha-<12 位 SHA>` 标签，把 git SHA、镜像 ID、摘要和基础镜像 digest 写入 `dist/release/images-*.txt`。`PUSH=1` 时推送并记录仓库摘要；工作区有未提交修改时默认拒绝构建。
- 部署：`AI_IMAGE` 和 `BUSINESS_IMAGE` 指向发布清单中的完整镜像引用（标签或 `@sha256:` 摘要）。`infra/hangzhou/compose.yaml` 中的 `chronoflow-ai:1.0.0`、`chronoflow-business:1.0.0` 只是本地构建默认值，不能作为生产版本标识。
- 回滚：取上一次发布清单中的摘要，设置 `AI_IMAGE`/`BUSINESS_IMAGE` 后 `docker compose up -d`，再按发布流程检查健康与权限。摘要不可变，标签可变，回滚记录应保存摘要而不是仅保存标签。

## 日志与敏感数据

数据库就绪检查失败仅记录异常类型和必要的用户标识，不输出异常正文或堆栈；头像回滚清理也不记录第三方异常正文。用户标识和其他服务日志仍须按敏感数据管理，并限制访问、配置保留期。杭州 Nginx 的访问日志省略查询字符串；错误日志、上游服务、第三方库和其他代理仍需单独检查，路径和用户标识也可能是敏感数据。旧版 `18443` 入口对响应设置 `no-store`。

## 回滚和排障

- 应用回滚：恢复已验证的旧镜像摘要（`AI_IMAGE`/`BUSINESS_IMAGE` 指向上一次发布清单中的摘要）及对应 Compose 和必要配置，再检查服务健康、权限和关键路径。不要把恢复数据库作为默认应用回滚步骤。
- 权限拒绝（`permission denied for table ...`）：确认 Java 实际连接用户（`SELECT current_user`），再按 `database/scripts/provision-app-role.sql` 的允许列表补齐并复跑脚本。不要在运行角色上直接 `GRANT ALL`，也不要改回初始化超级用户。
- Nginx 故障：先检查 `nginx -t`、证书、上游监听端口与日志；恢复前一份已验证配置后重载。
- `/ready` 失败：检查数据库连接、权限、首版表结构及服务日志；`/health` 仅说明进程存活。
- AI 请求不可用：确认模型凭据、Python `/ready` 和网关路由。
- 账号注销后的头像仍存在：检查 `AVATAR_CLEANUP_ENABLED`、对象存储权限及 `avatar_object_cleanups` 中的重试任务；注销响应不等待对象存储删除完成。不要在日志或工单中暴露完整对象地址。
- 附件对象未删除或上传后一直占用空间：检查 `ATTACHMENT_CLEANUP_ENABLED`、`attachment_object_cleanups` 的重试任务，以及未绑定附件是否超过 `ATTACHMENT_ORPHAN_HOURS`；同时确认 `chronoflow_app` 已获得附件表的 DML 和序列权限。
- 客户端提示「短信发送失败」：先直接调用接口确认状态码。`429 {"detail":"请稍后再获取验证码"}` 表示触发了频率限制而非服务故障，等待冷却后重试；只有 5xx 才是服务商或服务端问题。
- 客户端完全无法联网：确认 `app/frontend/mobile/.env.production` 的 `EXPO_PUBLIC_API_URL` 可达（当前为 `https://chronocloud.top:18443`，即兼容入口）。该地址在构建时被内联，改配置后必须**重新构建 APK**，改 `.env` 对已安装的 release 包无效。

## 生产安全配置

杭州 Compose 对 Java 和 Python 都强制设置 `APP_ENV=production`，两个服务仅接受 `development`、`test` 或 `production`，并在生产环境检查 JWT 密钥；Java 启用 Spring `production` profile 时也必须设置 `APP_ENV=production`，否则会拒绝启动，防止开发验证码误用于生产。Python 还要求 CORS 来源为明确的 HTTPS 来源（不含路径、凭据、查询参数或通配符）；开发环境的 HTTP 默认值不能用于生产。上线前必须配置独立强随机密钥，并验证实际环境变量及受限数据库角色。两个容器均以 UID/GID `10001` 运行，宿主机挂载目录必须只授予该组必要权限；不要通过 `--user 0` 或放宽为 `0777` 规避权限问题。Nginx 的缓存策略在服务器层统一设置，避免覆盖控制台和 API 的安全响应头。

## 高德地图代理

移动端地图 JS API 需要服务端安全代理。参考 `infra/hangzhou/amap-location.conf.example`，在服务器创建 `/etc/nginx/chronoflow-amap.conf` 并将安全密钥保存在该文件中，限制文件权限为 root 可读；不要将实际密钥提交到仓库。根据服务器 DNS 配置调整 resolver，并确认上游 TLS 校验、访问限制与日志不会泄露密钥。配置完成后执行 `nginx -t` 并平滑重载。客户端将 `EXPO_PUBLIC_AMAP_SERVICE_HOST` 设置为 HTTPS 域名加 `/_AMapService`，`EXPO_PUBLIC_AMAP_KEY` 设置为 Web 端 JS API Key；安全密钥不得放入客户端。


### 移除组织功能的数据库升级

先备份并在隔离副本验证 `database/migrations/20261219_remove_organization.sql`。脚本删除组织、租户、部门及其历史数据，须与新版应用一起部署。

### 2026-12-20 架构修复的数据库变更

新增迁移 `database/migrations/20261224_architecture_hardening.sql`，在 `20261223_seal_sensitive_data.sql` 之后、启动新版 Java/Python 之前执行。它建立 `schema_migrations`、`user_token_versions`、`admin_token_versions`，把 `event_batch_requests.event_ids`、`events.recurrence`/`skipped_dates`、`audit_logs.detail` 转为 JSONB，增加热查询组合索引、清理队列索引，建立附件 `(user_id, event_id/todo_id)` 复合外键和用户归属级联，并把加密 CHECK 收紧为完整 `cf1.<key>.<data>` 格式。`app-db-setup` 现在会给 `chronoflow_app` 读取 `schema_migrations`、禁止写入；`ai-db-setup` 会授予 `user_token_versions(user_id, version)` 的只读权限。迁移台账、备份、隔离副本验证和 `audit-sensitive-storage.sql` 检查仍按本文既有流程执行；未在真实服务器执行前不要声称已完成升级。

### 时纪号大小写与保留期迁移

应用 `20261225_number_claims.sql` 前停用应用写入，并备份数据库。该迁移保留现有时纪号，建立号码占用表，将号码唯一性改为区分大小写。迁移后重新执行 `app-db-setup` 授予业务角色权限，再启动对应版本的服务。已修改或注销的号码从操作时起保留一年；此迁移无法补录上线前没有记录的历史号码。

## 移动端构建与发布

- **应用身份**：Android application ID 与 iOS bundle ID 为 `com.chronocloud.chronoflow`，显示名“时纪流”，深链 scheme `chronoflow`。版本号与 Android versionCode 统一读取 `app/frontend/mobile/app.json`，发布前核对实际安装包与服务端版本元数据；旧包名 `com.chronoflow.app` 不能覆盖升级。
- **构建前置**：在 `app/frontend/mobile/.env.production` 配置可访问的 HTTPS `EXPO_PUBLIC_API_URL`、真实 App 备案号 `EXPO_PUBLIC_APP_FILING_NUMBER`（构建脚本校验格式，拒绝占位符和网站备案号）及所需的地图/AI 开关。`EXPO_PUBLIC_*` 会内联进客户端产物，禁止放服务端密钥。签名 keystore 与口令从仓库外受保护环境读取（默认 `~/.config/chronoflow/android-upload.env`，可用 `CHRONOFLOW_ANDROID_CREDENTIALS` 指定），需要 `CHRONOFLOW_ANDROID_KEYSTORE`、`CHRONOFLOW_ANDROID_KEYSTORE_PASSWORD`、`CHRONOFLOW_ANDROID_KEY_ALIAS`、`CHRONOFLOW_ANDROID_KEY_PASSWORD`；keystore 和口令不得提交到仓库。
- **Android**：在 `app/frontend/mobile` 执行 `./scripts/build-tencent-apk.sh`（Expo Android prebuild + Gradle `assembleRelease`）。默认生成剥离应用内更新安装器的应用商店包；官网直装包设置 `CHRONOFLOW_STORE_BUILD=0`。产物位于 `android/app/build/outputs/apk/release/app-release.apk`；Release 包内含 JS bundle，不需要 Metro。发布前核对 application ID、versionCode、签名、权限、API 地址与升级路径。安装遇到 `INSTALL_FAILED_UPDATE_INCOMPATIBLE` 时先核对包名、签名和版本，**不要直接卸载**（会删除设备本地数据）。
- **iOS 与原生变更**：iOS 需 EAS/Apple Developer 构建（Windows 本地无法构建）。`expo-calendar`、桌面组件、分享扩展、更新安装器等原生模块变更必须重新构建安装包，不能走 OTA；Expo OTA 当前未启用。
- **应用内更新**：Android 先构建并验证签名 APK、放置到可访问的更新地址，再把真实 `sha256`、`size_bytes`、版本、下载 URL 与发布说明写入 `app/backend/server/src/main/resources/app_version.json` 并部署业务服务；保留旧包用于回滚。占位值/待构建标记不得发布，客户端会校验大小与 SHA-256 后才交给系统安装器。
- 完整的真机、商店与备案待核实项见[产品需求说明](产品需求说明.md)与[技术需求说明](技术需求说明.md)；构建脚本不能替代真实设备与正式签名验收。
