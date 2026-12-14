# 开发与测试

命令默认从仓库根目录开始。依赖版本以各模块的 `package-lock.json`、`pom.xml` 和 `requirements.txt` 为准。准备 Java 21、Python 3.14、Node.js 22 的最新维护版本及 npm、Docker Compose；Android 原生构建还需要对应 Android SDK 和 JDK。前端 CI 使用 Node.js 22，测试依赖 Node 的 TypeScript 类型擦除和模块解析钩子；旧版 Node 可能无法运行。

Java Maven Wrapper 固定发行包的 SHA-256；升级 Maven 时须从可信来源验证新发行包并同步更新校验值。已有的 Wrapper 缓存不会因配置变化自动重新下载，应按需要独立核验。

## 快速校验（推荐入口）

前端改动提交前，在**仓库根目录**执行一条命令即可完成全部检查：

```bash
npm run verify
```

它会依次执行：

1. `scripts/check-rules.mjs` —— 零依赖静态规则门禁（见下文「静态规则」）
2. 移动端 `tsc --noEmit` + 单元测试
3. 管理后台 `tsc --noEmit` + 单元测试 + `vite build`

也可单独执行 `npm run check:rules` / `check:mobile` / `check:admin`。CI（`.github/workflows/frontend.yml`）使用同一套命令，CI 还会在独立环境检查 Nginx 配置；本地通过不保证外部依赖和 CI 环境可用。

## Python 依赖锁

`app/backend/python/requirements.txt` 只声明允许的版本范围；镜像和 CI 安装以 `requirements.lock` 为准，其中固定全部传递依赖并带文件哈希。锁文件以 PyPI（权威索引）解析；镜像安装优先使用阿里云镜像源，并以 PyPI 作为回退索引，因为镜像源可能滞后数天、缺少锁中刚发布的版本。哈希固定具体制品，两个索引取到的文件必须一致。在 Python 3.14 环境重新生成：

```bash
cd app/backend/python
pip install 'pip<26' 'pip-tools==7.7.0'
pip-compile --generate-hashes --no-strip-extras \
  --output-file requirements.lock requirements.txt
```

若目标服务器无法访问 PyPI，需先让镜像源同步到锁中版本，或在能访问 PyPI 的可信机器上按锁文件下载制品并导入；不要通过放宽 `requirements.txt` 范围来绕过。

CI 的 `scripts/check-python-lock.sh` 会重新解析并比较包与哈希（忽略注释头），锁过期即失败；本地可用同一脚本自查。`requirements-test.txt` 只用于测试依赖，不参与镜像安装。

## 本地数据库初始化

```bash
docker compose -f infra/local/compose.yaml up -d postgres
docker compose -f infra/local/compose.yaml exec -T postgres \
  psql -U chronoflow -d chronoflow -X -v ON_ERROR_STOP=1 --single-transaction < database/schema.sql
```

默认开发数据库为 `127.0.0.1:5433/chronoflow`，端口仅绑定本机回环地址，账号及开发密码见 `infra/local/compose.yaml`。修改端口绑定后需重建该服务容器才能生效；保留既有数据时不要删除数据卷。仅在新建的空数据库上运行初始化，使用数据库所有者，不使用生产受限角色。已有数据库不要运行初始化脚本。

本地可以直接用所有者账号开发；需要复现生产权限时，在初始化后执行 `database/scripts/provision-app-role.sql` 和 `database/scripts/provision-ai-role.sql`，再把服务账号改为对应角色。`scripts/test-app-db-role.sh`、`scripts/test-ai-db-role.sh` 和 `scripts/test-tenant-relations.sh` 会在一次性容器中验证授权、权限拒绝和迁移行为，不会连接本地或生产数据库。

## 启动后端

在新的终端运行 Java，默认监听 `127.0.0.1:8081`；确需其他设备连接时可显式设置 `SERVER_ADDRESS`：

```bash
cd app/backend/java
./mvnw spring-boot:run
```

Python 默认读取本地 PostgreSQL 开发连接，默认关闭 AI；以下命令监听 `8000`：

```bash
cd app/backend/python
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

两端的 `JWT_SECRET` 必须相同；开发默认值见各自配置。AI 开启需同时配置 `AI_CHAT_ENABLED`、模型凭据及客户端开关。生产环境变量以 `infra/hangzhou/*.env.example` 为模板，不要把真实值提交到 Git。

## 启动前端

### 管理后台

```bash
cd app/frontend/admin
npm ci
npm run dev
```

Vite 开发与预览服务默认仅监听 `127.0.0.1`，开发代理将 `/api` 转发至本机 Java `8081`。确需局域网访问时，可显式使用 `npm run dev -- --host 0.0.0.0`，并控制网络访问范围。

### 移动端

`package.json` 对 Expo 指纹工具的 `minimatch` 指定了修复版覆盖；该版本超出上游声明的主版本范围。调整 Expo 或此覆盖时，需重新检查依赖审计、Android JS 导出、指纹生成和原生 Release 构建兼容性。

`app/frontend/mobile/patches/` 中的依赖补丁由 `postinstall` 的 `patch-package` 应用。前端 CI 使用 `npm ci --ignore-scripts` 安装，因此会额外执行 `npx --no-install patch-package --error-on-fail` 重放并校验补丁；补丁因依赖升级失效时 CI 失败。本地可用同一命令排查。该检查只证明补丁可应用，Android 原生构建、Gradle 补丁结果和真机安装仍需在发布验证环境单独检查。

端侧 OCR 使用 `rn-mlkit-ocr`（Google ML Kit），已在 `app.json` 配置插件并打包中文模型；它含原生代码，需要 dev client 或 `expo prebuild`，Expo Go 不可用。首次接入需在 dev client / release 包中验证中文模型可正常加载（含 R8/混淆环境）。

语音识别使用 `expo-audio`（App 内录音，含原生模块）与 `expo-document-picker`（选语音条）；ASR 由 Python 侧 DashScope paraformer 实时接口完成，音频转码依赖镜像内的 ffmpeg（见 `app/backend/python/Dockerfile`）。`requirements.txt` 新增 `websockets` 直接依赖，发布前需按 [Python 依赖锁](#python-依赖锁) 重新生成 `requirements.lock`。

有两种运行方式，**用途不同，不要混用**：

| 方式 | 命令 | 适用场景 | 说明 |
| --- | --- | --- | --- |
| Metro 调试 | `npm start`（或 `npm run android`） | 日常开发、需要热更新 | 依赖 Metro 服务；用 dev client 连接 |
| **Release 包** | `./scripts/build-tencent-apk.sh` | 模拟器/真机验收、发版 | JS 已打进 APK，**完全不需要 Metro** |

Release 构建会先执行 `expo prebuild --platform android`，再执行 `assembleRelease`；该脚本没有传 `--clean`，已有原生目录的处理以 Expo 实际执行结果为准。脚本对 Gradle worker、堆内存和 CMake 并发设置了较保守的默认值，但不能保证构建不会耗尽 WSL 或系统资源；运行前应检查余量。它要求：

- 签名凭据默认位于仓库外的 `~/.config/chronoflow/android-upload.env`（含 keystore 路径与口令），可用 `CHRONOFLOW_ANDROID_CREDENTIALS` 指定受保护的配置文件；`build.gradle` 在缺少签名参数时会直接失败。SDK 优先使用 `ANDROID_HOME` 或 `ANDROID_SDK_ROOT`，否则使用 `~/.android-sdk`。
- `.env.production` 中 `EXPO_PUBLIC_API_URL` 必须是可访问的 HTTPS 地址，且 `EXPO_PUBLIC_APP_FILING_NUMBER` 必须是**真实备案号**（形如 `浙ICP备2026042211号-2A`，以 `A` 结尾）。占位符会被脚本拒绝。详见 [移动端发布](mobile-release.md)。

安装到模拟器或真机时若报 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`，先诊断再决定是否覆盖安装：核对设备上已安装包的包名和签名证书是否与待安装包一致，确认是否存在可用的数据备份或升级路径。该错误不只由 debug 包引起，不同 release keystore、历史上架包或改过包名的安装包都会触发。**卸载会删除该 App 的本地数据且无法恢复**，只有在确认无保留价值或已完成导出后才执行 `adb uninstall`；核对与备份步骤见[移动端发布](mobile-release.md#本机安装与验证)。

移动端 `.env` 用于 Metro 调试；`.env.production` 用于 release 构建，两者不要混淆。地图及 AI 开关参考 `.env.example`。

移动端示例默认指向线上 API；如需连接本地 Java，应将开发用 `EXPO_PUBLIC_API_URL` 指向设备能够访问的主机或代理地址。设备里的 `localhost` 指设备自身；Android 模拟器常用 `10.0.2.2` 访问模拟器宿主机，但在 WSL、Windows 和真机之间还需核对实际转发与网络地址。Java 默认只监听回环地址；跨设备访问需显式调整 `SERVER_ADDRESS`，并用防火墙限制访问范围。Release 包禁用明文 HTTP，验收地址须使用有效的 HTTPS。

## 验证

### Java

`.github/workflows/backend.yml` 对后端和数据库变更运行 Java 与 Python 测试。

通过 Testcontainers 使用独立 PostgreSQL，需要 Docker 可用：

```bash
cd app/backend/java
./mvnw clean test
```

### AI 数据库权限

使用独立临时 PostgreSQL 容器检查角色授权、敏感数据访问和异常授权拒绝；该检查不会连接本地或生产数据库：

```bash
./scripts/test-ai-db-role.sh
```

### Python

单元及 API 测试使用测试配置，不调用真实模型。先在虚拟环境中执行 `pip install -r requirements-test.txt` 安装测试依赖：

```bash
cd app/backend/python
. .venv/bin/activate
APP_ENV=test JWT_SECRET=test-only-secret-with-at-least-32-characters \
DASHSCOPE_API_KEY= AI_CHAT_ENABLED=false python -m unittest discover -s tests -v
```

真实 PostgreSQL AI 回归使用模拟模型：先准备名称以 `_test` 结尾、已按首版结构初始化的隔离数据库，再设置 `DATABASE_URL`、测试用 `JWT_SECRET`，执行 `PYTHONPATH=. python tests/check_postgres_chat.py`。验证受限角色时，将 `DATABASE_URL` 设置为 AI 角色连接，另将 `TEST_ADMIN_DATABASE_URL` 设置为同一数据库的所有者连接，用于测试数据准备、清理及模拟连接中断。两个地址必须指向同一本地测试库，不能包含查询参数或片段。脚本会清理它创建的测试账户与会话，禁止指向生产数据库。

跨 Java 和 Python 的冒烟脚本 `app/backend/java/scripts/smoke-auth-todos.py` 会创建账户、日程数据并停用测试账户，不会自动清理。仅在一次性本地测试数据库上运行，确认两个本地服务都连接该库并启用测试用开发验证码；脚本对 `TEST_DATABASE_URL` 拒绝查询参数和片段，但无法验证服务自身的数据库连接，运行前必须人工核对。

### 前端

两个前端的测试统一用 Node 内置 test runner 运行 TypeScript 源码（`--experimental-strip-types`），
`app/scripts/register-ts-hook.mjs` 由两个前端共用，负责补全项目内省略的 `.ts` / `.tsx` 扩展名：

```bash
cd app/frontend/mobile && npm test     # 14 个文件
cd app/frontend/admin  && npm test     # 3 个文件
```

覆盖的纯逻辑：

| 模块 | 测试 | 覆盖内容 |
| --- | --- | --- |
| 移动端 | `session-cleanup.test.mjs` | 存储异常时独立尝试会话和偏好清理 |
| 移动端 | `token-store.test.mjs` | 旧令牌迁移和双存储清理失败处理 |
| 两个前端 | `api-cancellation.test.mjs` | 已取消请求及响应正文读取超时 |
| 移动端 | `real-name-url.test.mjs` | 实名认证 HTTPS 地址与回跳来源、路径校验 |
| 移动端 | `api-session.test.mjs` | 权限拒绝与令牌失效区分、并发失效通知去重 |
| 移动端 | `schedule.test.mjs` | 重复日程月末 clamp、远期日程、跳过日期、提醒排序 |
| 移动端 | `chat-session.test.mjs` / `chat-stream.test.mjs` | 会话代际守卫、SSE 帧解析 |
| 移动端 | `chat-link-safety.test.mjs` | 外链白名单（防 `javascript:` / `intent://` 注入） |
| 移动端 | `expo-plugins.test.mjs` | 本地 Expo 插件解析与主清单安全标记 |
| 移动端 | `navigation.test.mjs` / `transition.test.mjs` | 页面层级约束、**转场方向语义** |
| 移动端 | `organization-calendar.test.mjs` / `todo-format.test.mjs` | 组织日历合并、待办文案 |
| 管理后台 | `department-permissions.test.mjs` | **部门行操作权限矩阵**（primary/admin/member × 各状态） |
| 管理后台 | `organizations.test.mjs` | 组织树扁平化 |

这些测试是纯函数级的；按改动范围仍需补充模拟器、真机和服务商集成验证，单元测试不能替代真实登录或正式环境验证。

## 静态规则

`scripts/check-rules.mjs` 是零依赖的规则门禁（不引入 ESLint，避免额外安装与配置漂移），用于拦截本仓库历史上真实发生过的问题：

| 规则 | 拦截内容 |
| --- | --- |
| `no-native-dialog` | `window.confirm/prompt/alert` —— 必须用 `useConfirmDialog()` |
| `no-any` / `no-ts-ignore` | 类型逃逸 |
| `no-client-secret` | 把服务端密钥写进 `EXPO_PUBLIC_*` / `VITE_*`（会被内联进前端产物） |
| `no-green-token` | 引用已废弃的 `green` token（其值为近黑色，语义误导） |

新增规则时同时更新该文件；CI 通过根 `package.json` 的 `npm run check:rules` 调用同一入口（扫描 `app/frontend/mobile/src`、`app/frontend/mobile/plugins`、`app/frontend/admin/src`），因此本地与 CI 的扫描范围不会分叉。修改扫描范围只需调整根 `package.json`，不要在 CI 中重复目录列表。

## 部门账号增量结构（开发中）

`database/migrations/20261209_department_accounts.sql` 为已有数据库提供部门账号增量结构；新空库的 `schema.sql` 已包含同一结构，不能重复执行。升级已有数据库前应先备份、检查现有租户和人员数据，并在隔离副本验证；迁移本身不会把旧成员关系自动转换为已申领的部门身份。组织与部门功能仍在开发，迁移文件可能继续调整，不应视为正式发布脚本。

后续增量迁移（新空库的 `schema.sql` 尚未包含，需在已有数据库上单独执行）：

- `database/migrations/20261210_tenant_scoped_relations.sql`：为 `organization_memberships`、`join_requests` 增加 `(tenant_id, id)` 复合外键。执行前先以 `--single-transaction` 运行，脚本会在任何 DDL 之前检查跨租户/悬空行并中止；已有跨租户数据需人工核对后修正，脚本不会自动删除。回滚语句写在文件头注释中。
- `database/migrations/20261210_organization_feedback_retention.sql`：以数据库注释记录组织反馈的保留与去标识契约，可重复执行。

`database/schema.sql` 的基线尚未包含这两个迁移（由数据库负责人统一合并），新空库初始化后需按顺序补跑，否则上述约束和注释缺失。
