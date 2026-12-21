# server — 可执行装配模块

- **职责**：`ChronoFlowApplication`、`config`（Spring Security、敏感数据 Bean）、`web`（`ApiErrorHandler` 与 `/health`、`/ready`、`/app/version`）、`application.yaml`、`app_version.json`、容器健康检查与 Dockerfile。
- **依赖**：全部业务模块（`common`、`attachment`、`auth`、`event`、`todo`、`platform`、`admin`）。
- **产物**：`server/target/chronoflow-business-1.0.0.jar`（唯一可执行 jar）。
- **约束**：不写业务逻辑；新增 Controller 应放回对应业务模块。测试资源通过 `../../../database` 复制 `schema.sql` 与迁移供集成测试使用。
- **验证**：`./mvnw -pl server -am test`（集成测试需要 Docker/Testcontainers 或隔离测试库）。
