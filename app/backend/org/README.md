# org — 群组

- **职责**：群组、成员与角色、邀请/邀请码/审核入群、群公告、群日程、群待办、已读回执、逐成员完成与反馈/打回、群组通知与推送设备。
- **包**：`com.chronocloud.chronoflow.org`（`controller`、`service`、`mapper`、`model`、`security`）。
- **直接依赖**：`common`、`attachment`、`event`（仅复用重复规则与出现次数计算）。
- **对外入口**：`GroupService`、`GroupEventService`、`GroupTodoService`、`GroupNotificationService`、`GroupAttachmentAccessChecker`。
- **约束**：不依赖旧租户/部门/平台管理模型；不依赖 `auth`，用户展示信息直接读取 `users` 的公开字段。
- **验证**：`./mvnw -pl chronoflow-org -am test`。
