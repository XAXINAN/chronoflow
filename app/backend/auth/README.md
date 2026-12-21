# auth — 账户与认证

- **职责**：手机验证码/密码登录、JWT 签发与令牌版本、个人资料、时纪号、邮箱/手机号绑定、个人密码、实名认证、头像、账户注销与会话路由策略。
- **包**：`com.chronocloud.chronoflow.auth`（`controller`、`service`、`repository`、`mapper`、`model`、`security`）。
- **直接依赖**：`common`、`attachment`。
- **对外入口**：`AuthService`、`ProfileService`、`UserTokenVersions`、`AdminTokenVersions`、`RoutePolicy`、`UserAuthFilter`/`AdminAuthFilter` 及契约 record。
- **说明**：注销账户时通过 `AttachmentService` 清理附件，是本模块对 `attachment` 的唯一业务依赖。
- **验证**：`./mvnw -pl auth -am test`。
