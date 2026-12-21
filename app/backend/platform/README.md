# platform — 平台管理

- **职责**：平台账户状态查询与停用/启用、管理员账户管理、审计查询与记录。
- **包**：`com.chronocloud.chronoflow.platform`（`controller`、`service`、`repository`、`mapper`、`model`）。
- **直接依赖**：`common`、`auth`。
- **对外入口**：`PlatformAccountService`、`PlatformManagementService` 及 `PlatformResponses`/`PlatformRequests`/`AccountStatusRequest` record。
- **约束**：不依赖 `admin`；不提供个人日程/待办接口。
- **验证**：`./mvnw -pl platform -am test`。
