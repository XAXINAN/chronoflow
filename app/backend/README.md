# 后端模块（app/backend）

`app/backend` 是 Maven 多模块聚合工程（Java 21 / Spring Boot 3.5），**一个模块对应一个业务边界**。`server` 是唯一可执行的装配模块，其余模块产出普通 jar，由它统一启动。`ai/` 是独立的 Python/FastAPI 快捷识别模块，不参与 Maven reactor。

## 模块一览

| 模块（目录 / artifactId） | 职责 | 直接依赖的内部模块 | 主要入口 |
| --- | --- | --- | --- |
| `common` / `chronoflow-common` | 共享内核：`ApiException`、加密与联系人索引、`ObjectStore`、审计、分页、清理维护、`ErrorResponseWriter`。**不得依赖任何业务模块** | 无 | `common.security`、`common.storage`、`common.audit` |
| `attachment` / `chronoflow-attachment` | 附件上传、校验、绑定、签名预览与清理 | `common` | `AttachmentService`、`AttachmentUploadService` |
| `auth` / `chronoflow-auth` | 账户、登录与令牌、资料、验证码、实名认证、头像、注销 | `common`、`attachment` | `AuthService`、`UserTokenVersions`、`RoutePolicy` |
| `event` / `chronoflow-event` | 日程、重复规则、跳过日期、批量创建幂等 | `common`、`attachment` | `EventService`、`EventBatchService` |
| `todo` / `chronoflow-todo` | 待办 CRUD 与完成状态 | `common`、`attachment` | `TodoService` |
| `platform` / `chronoflow-platform` | 平台账户状态、管理员管理、审计查询 | `common`、`auth` | `PlatformAccountService`、`PlatformManagementService` |
| `admin` / `chronoflow-admin` | 管理员登录会话与管理 API（`/admin/*`），复用 platform 的领域服务 | `common`、`auth`、`platform` | `AdminService`、`AdminController` |
| `server` / `chronoflow-business` | 唯一可执行装配模块：`ChronoFlowApplication`、`config`、`web`、`application.yaml`、`app_version.json`、健康检查、Dockerfile | 其余全部 Maven 模块 | `java -jar server/target/chronoflow-business-1.0.0.jar` |
| `ai`（非 Maven） | 日程/待办快捷识别（Python/FastAPI），只读取身份与令牌版本表 | 不参与 Java 依赖 | `uvicorn app.main:app` |

Maven reactor 顺序：`common → attachment → auth → event → todo → platform → admin → server`。

## 多人协作约束

1. **按业务域划分模块，不按技术层建模块。** 每个业务模块内部保留自己的 `controller / service / repository / mapper / model`；不要新增 `controllers`、`services`、`entities` 这类横跨所有业务的模块。
2. **依赖必须单向、无环。** 模块只能直接依赖上表列出的内部模块；新增或调整内部依赖需要同步本表、模块 README、`docs/architecture.md` 和评审说明。Maven reactor 自身会拒绝循环依赖。
3. **跨模块只调用公开契约。** 只能使用对方的公开 Service、DTO/record 和明确导出的类型；禁止直接使用别的模块的 Mapper、Repository 或持久化 Entity。`common` 只放与业务无关的共享能力，不得出现业务领域类型或反向依赖。
4. **`server` 不写业务逻辑。** 它只做装配、全局 Web/Security 配置、系统接口（`/health`、`/ready`、`/app/version`）和打包。新增 Controller 属于对应业务模块。
5. **模块独立可测。** 每个模块有自己的 `src/test` 和依赖声明；只运行某模块：`./mvnw -pl <module> -am test`（`-am` 会构建其依赖）。提交前至少跑根 `./mvnw test`（在 `app/backend` 下）；`ai` 模块为 `cd ai && python -m unittest discover -s tests -v`。
6. **共享代码先判断归属。** 只有与业务无关、可被所有模块依赖的能力才放 `common`；跨领域流程由编排方负责（例如 `auth` 注销账户时调用 `attachment` 清理附件）。不要为了复用把业务概念塞进 `common`。
7. **包名与接口保持稳定。** Maven 模块名是协作边界，Java 包名保持 `com.chronocloud.chronoflow.<domain>`（`server` 承载 `config`、`web` 和根启动类），API 路由与数据库结构不因模块拆分而改变。
8. **模块 README 由模块所有者维护。** 职责、依赖或对外入口变化时同步更新该模块 README、本文件与 `docs/architecture.md`。

## 构建与运行

模块边界静态检查（在仓库根目录执行，CI 在 Maven 测试前同样执行）：

```bash
python3 scripts/check-backend-modules.py
```

```bash
cd app/backend
./mvnw -B test                              # 全部 Maven 模块
./mvnw -B -pl server -am package -DskipTests
java -jar server/target/chronoflow-business-1.0.0.jar
```

Java 启动前需要 `SENSITIVE_DATA_ACTIVE_KEY`、`SENSITIVE_DATA_KEYS` 和 `SENSITIVE_CONTACT_INDEX_KEY`，模板见 `server/.env.example`。本地数据库、前端与快捷识别的启动方式见 [开发文档](../../docs/development.md)。`server/Dockerfile` 以 `app/backend` 为构建上下文；`ai/Dockerfile` 以 `app/backend/ai` 为上下文。

## 历史文档

`docs/WORK-HANDOFF.md`、`docs/architecture-review-2026-12-20.md` 等 2026-12-21 之前的记录使用拆分前的 `app/backend/java`、`app/backend/python` 路径，仅供追溯；当前目录以本文件为准。
