# Java 业务服务

该模块提供认证、账户、日程、待办、平台和租户 API。根包为 `com.chronocloud.chronoflow`，启动类位于该包；使用 Java 21、Maven Wrapper 和 MyBatis-Plus。

> 本文档引用仓库根目录的 `docs/`。导出或推送源码时必须同时包含 `docs/`、`scripts/` 与 `.github/`，否则以下链接在远端不可用；交付范围说明见 `docs/deployment.md` 的「文档交付范围」。

- [架构与代码分层](../../../docs/architecture.md)
- [本地启动和 PostgreSQL 测试](../../../docs/development.md)
- [接口分组](../../../docs/api.md)
- [生产部署与回滚](../../../docs/deployment.md)

Java 不在启动时修改数据库结构；新建空数据库使用仓库级 `database/schema.sql` 初始化。
