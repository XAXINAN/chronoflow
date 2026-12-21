# common — 共享内核

- **职责**：与业务无关的公共能力——`ApiException`/分页/通用响应、敏感数据加密与联系方式索引、`ObjectStore`、审计写入、保留期清理、`ErrorResponseWriter`。
- **包**：`com.chronocloud.chronoflow.common`（`audit`、`error`、`http`、`maintenance`、`model`、`pagination`、`security`、`storage`）。
- **直接依赖**：无内部模块；不得引入任何业务模块。
- **约束**：不放业务规则、业务 DTO 或 Entity；加密、密钥与对象存储契约变化需走安全/架构评审并更新 `docs/data-encryption-plan.md`。
- **验证**：`./mvnw -pl common -am test`。
