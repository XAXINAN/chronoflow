# event — 日程

- **职责**：日程创建/查询/修改/删除、重复规则与出现次数计算、跳过某次出现、地图地点元数据、批量日程幂等创建。
- **包**：`com.chronocloud.chronoflow.event`（`controller`、`domain`、`service`、`repository`、`mapper`、`model`）。
- **直接依赖**：`common`、`attachment`。
- **对外入口**：`EventService`、`EventBatchService`、`RecurrenceRule`/`OccurrenceCalculator`、请求/响应 record。
- **约束**：不依赖 `todo`、`platform`、`admin`；附件相关只调用 `attachment` 的 Service 与契约类型。
- **验证**：`./mvnw -pl event -am test`。
