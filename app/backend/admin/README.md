# admin — 管理 API 与会话

- **职责**：`/admin/*` 管理入口（管理员登录/退出、会话、管理员与用户管理兼容接口），内部委托 `platform` 领域服务。
- **包**：`com.chronocloud.chronoflow.admin`（`controller`、`service`、`repository`、`mapper`、`model`）。
- **直接依赖**：`common`、`auth`、`platform`。
- **对外入口**：`AdminService`、`AdminController` 与请求/响应 record。
- **约束**：不直接访问 `platform` 的 Mapper/Repository；只用其 Service 与契约 record。
- **验证**：`./mvnw -pl admin -am test`。
