# attachment — 附件

- **职责**：个人日程/待办的附件上传意图、OSS staging 校验、最终对象复制、绑定、预览令牌与清理队列。
- **包**：`com.chronocloud.chronoflow.attachment`（`controller`、`service`、`mapper`、`model`）。
- **直接依赖**：`common`。
- **对外入口**：`AttachmentService`、`AttachmentUploadService`、`AttachmentCleanup`、`AttachmentPreviewTokens` 及 `model` 中的契约 record。
- **约束**：不直接访问日程/待办的 Mapper 或表；调用方传入所属用户与归属标识并校验边界。
- **验证**：`./mvnw -pl attachment -am test`。
