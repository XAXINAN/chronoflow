# todo — 待办

- **职责**：待办的创建、查询、PATCH 更新（可空语义）、删除与完成状态，以及附件绑定。
- **包**：`com.chronocloud.chronoflow.todo`（`controller`、`service`、`repository`、`mapper`、`model`）。
- **直接依赖**：`common`、`attachment`。
- **对外入口**：`TodoService`、请求与响应 record。
- **约束**：不依赖 `event`、`platform`、`admin`；附件只经 `attachment` 的 Service 与契约类型。
- **验证**：`./mvnw -pl todo -am test`。
