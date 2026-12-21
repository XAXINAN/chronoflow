# 开发与测试

命令默认从仓库根目录开始。依赖版本以各模块的 `package-lock.json`、`pom.xml` 和 `requirements.txt` 为准。准备 Java 21、Python 3.14、Node.js 22 的最新维护版本及 npm、Docker Compose；Android 原生构建还需要对应 Android SDK 和 JDK。前端 CI 使用 Node.js 22，测试依赖 Node 的 TypeScript 类型擦除和模块解析钩子；旧版 Node 可能无法运行。

Java Maven Wrapper 固定发行包的 SHA-256；升级 Maven 时须从可信来源验证新发行包并同步更新校验值。已有的 Wrapper 缓存不会因配置变化自动重新下载，应按需要独立核验。

Java 启动前需要 `SENSITIVE_DATA_ACTIVE_KEY`、`SENSITIVE_DATA_KEYS` 和独立的 `SENSITIVE_CONTACT_INDEX_KEY`，示例见 `app/backend/server/.env.example`。本地开发也需要自己生成独立的 32 字节 Base64 密钥，并在该数据库生命周期内稳定保管；不要提交真实值。修改或丢失密钥会导致既有密文不可读取或索引不可查询，详细迁移与轮换见 [敏感数据加密说明](data-encryption-plan.md)。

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

`app/backend/ai/requirements.txt` 只声明允许的版本范围；镜像和 CI 安装以 `requirements.lock` 为准，其中固定全部传递依赖并带文件哈希。锁文件以 PyPI（权威索引）解析；镜像安装优先使用阿里云镜像源，并以 PyPI 作为回退索引，因为镜像源可能滞后数天、缺少锁中刚发布的版本。哈希固定具体制品，两个索引取到的文件必须一致。在 Python 3.14 环境重新生成：

```bash
cd app/backend/ai
pip install 'pip<26' 'pip-tools==7.6.0'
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

本地可以直接用所有者账号开发；需要复现生产权限时，在初始化后执行 `database/scripts/provision-app-role.sql` 和 `database/scripts/provision-ai-role.sql`，再把服务账号改为对应角色。`scripts/test-app-db-role.sh`、`scripts/test-ai-db-role.sh` 会在一次性容器中验证授权、权限拒绝和迁移行为，不会连接本地或生产数据库。

## 启动后端

在新的终端构建并运行 Java 后端（`server` 是唯一可执行的装配模块），默认监听 `127.0.0.1:8081`；确需其他设备连接时可显式设置 `SERVER_ADDRESS`：

```bash
cd app/backend
./mvnw -pl server -am -DskipTests package
java -jar server/target/chronoflow-business-1.0.0.jar
```

模块划分、依赖约束与单模块验证命令见 [`app/backend/README.md`](../app/backend/README.md)。

Python 默认读取本地 PostgreSQL 开发连接，；以下命令监听 `8000`：

```bash
cd app/backend/ai
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

两端的 `JWT_SECRET` 必须相同；开发默认值见各自配置。快捷识别需要模型凭据。生产环境变量以 `infra/hangzhou/*.env.example` 为模板，不要把真实值提交到 Git。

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

有两种运行方式，**用途不同，不要混用**：

| 方式 | 命令 | 适用场景 | 说明 |
| --- | --- | --- | --- |
| Metro 调试 | `npm start`（或 `npm run android`） | 日常开发、需要热更新 | 依赖 Metro 服务；用 dev client 连接 |
| **Release 包** | `./scripts/build-tencent-apk.sh` | 模拟器/真机验收、发版 | JS 已打进 APK，**完全不需要 Metro** |

Release 构建会先执行 `expo prebuild --platform android`，再执行 `assembleRelease`；该脚本没有传 `--clean`，已有原生目录的处理以 Expo 实际执行结果为准。脚本对 Gradle worker、堆内存和 CMake 并发设置了较保守的默认值，但不能保证构建不会耗尽 WSL 或系统资源；运行前应检查余量。它要求：

- 签名凭据默认位于仓库外的 `~/.config/chronoflow/android-upload.env`（含 keystore 路径与口令），可用 `CHRONOFLOW_ANDROID_CREDENTIALS` 指定受保护的配置文件；`build.gradle` 在缺少签名参数时会直接失败。SDK 优先使用 `ANDROID_HOME` 或 `ANDROID_SDK_ROOT`，否则使用 `~/.android-sdk`。
- `.env.production` 中 `EXPO_PUBLIC_API_URL` 必须是可访问的 HTTPS 地址，且 `EXPO_PUBLIC_APP_FILING_NUMBER` 必须是**真实备案号**（形如 `浙ICP备2026042211号-2A`，以 `A` 结尾）。占位符会被脚本拒绝。发布前请在构建环境核对签名凭据和真实备案信息。

安装到模拟器或真机时若报 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`，先诊断再决定是否覆盖安装：核对设备上已安装包的包名和签名证书是否与待安装包一致，确认是否存在可用的数据备份或升级路径。该错误不只由 debug 包引起，不同 release keystore、历史上架包或改过包名的安装包都会触发。**卸载会删除该 App 的本地数据且无法恢复**，只有在确认无保留价值或已完成导出后才执行 `adb uninstall`；执行前请先备份并确认升级路径。

移动端 `.env` 用于 Metro 调试；`.env.production` 用于 release 构建，两者不要混淆。地图配置参考 `.env.example`。

移动端示例默认指向线上 API；如需连接本地 Java，应将开发用 `EXPO_PUBLIC_API_URL` 指向设备能够访问的主机或代理地址。设备里的 `localhost` 指设备自身；Android 模拟器常用 `10.0.2.2` 访问模拟器宿主机，但在 WSL、Windows 和真机之间还需核对实际转发与网络地址。Java 默认只监听回环地址；跨设备访问需显式调整 `SERVER_ADDRESS`，并用防火墙限制访问范围。Release 包禁用明文 HTTP，验收地址须使用有效的 HTTPS。

## 验证

### Java

`.github/workflows/backend.yml` 对后端和数据库变更运行 Maven 多模块测试与 `ai` 模块测试。

通过 Testcontainers 使用独立 PostgreSQL，需要 Docker 可用：

```bash
cd app/backend
./mvnw clean test
```

只运行某个模块及其依赖：`./mvnw -pl <module> -am test`（例如 `./mvnw -pl auth -am test`）。`server` 集成测试需要 Docker/Testcontainers；没有 Docker 时按下一段设置隔离测试库。

在仓库根目录执行 `python3 scripts/check-backend-modules.py` 校验 Maven 模块依赖与 Java import 边界；CI 会在 Maven 测试前执行同一检查。

迁移和密钥轮换测试还使用 `SENSITIVE_TEST_DATABASE_URL` 指向的独立 PostgreSQL；CI 为此创建临时数据库。未设置该变量时，这几项测试会跳过。每项测试在该数据库内创建并删除随机测试 schema，不要指向生产数据库。

如果本机没有 Docker，可在**一次性的本地测试数据库**上手动初始化当前 `database/schema.sql`，将数据库名设为以 `_test` 结尾，并通过 `CHRONOFLOW_INTEGRATION_JDBC_URL`、`CHRONOFLOW_INTEGRATION_DB_USER`、`CHRONOFLOW_INTEGRATION_DB_PASSWORD` 运行 Java 集成测试；测试会清空其中的业务数据。该 URL 只接受回环地址、以 `_test` 结尾的数据库名，且不接受 URL 参数。不要连接有保留价值的数据库。独立设置 `SENSITIVE_TEST_DATABASE_URL` 以运行迁移和轮换测试。

### AI 数据库权限

使用独立临时 PostgreSQL 容器检查角色授权、敏感数据访问和异常授权拒绝；该检查不会连接本地或生产数据库：

```bash
./scripts/test-ai-db-role.sh
```

### Python

单元及 API 测试使用测试配置，不调用真实模型。先在虚拟环境中执行 `pip install -r requirements-test.txt` 安装测试依赖：

```bash
cd app/backend/ai
. .venv/bin/activate
APP_ENV=test JWT_SECRET=test-only-secret-with-at-least-32-characters \
DASHSCOPE_API_KEY= python -m unittest discover -s tests -v
```


跨 Java 和 Python 的冒烟脚本 `app/backend/scripts/smoke-auth-todos.py` 会创建账户、日程数据并停用测试账户，不会自动清理。仅在一次性本地测试数据库上运行，确认两个本地服务都连接该库并启用测试用开发验证码；脚本对 `TEST_DATABASE_URL` 拒绝查询参数和片段，但无法验证服务自身的数据库连接，运行前必须人工核对。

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
| 移动端 | `expo-plugins.test.mjs` | 本地 Expo 插件解析与主清单安全标记 |
| 移动端 | `navigation.test.mjs` / `transition.test.mjs` | 页面层级约束、**转场方向语义** |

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


## 移除组织功能的数据库升级

已有数据库先备份，在隔离副本验证 `database/migrations/20261219_remove_organization.sql`，再按部署流程执行。该脚本删除组织、租户、部门及其历史数据，并保留个人密码和平台审计。
