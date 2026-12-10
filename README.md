# 时纪流 ChronoFlow

时纪流是面向个人的日程与待办应用，包含移动端、管理后台、Java 业务服务和 Python AI 服务。本仓库的文档描述**当前工作区代码**；工作区可能包含尚未部署的修改，不能据此判断线上版本。

| 模块 | 目录 | 职责 |
| --- | --- | --- |
| 移动端 | `app/frontend/mobile` | 日历、日程、待办、账户和租户申请 |
| 管理后台 | `app/frontend/admin` | 平台、租户、组织及人员管理 |
| 业务 API | `app/backend/java` | 账户、认证、日程、待办及管理 API |
| AI API | `app/backend/python` | 可配置启用的对话、流式输出和工具 |
| 基础设施 | `infra` | PostgreSQL、杭州 Compose 与 Nginx 配置 |

从 [开发指南](docs/development.md) 启动本地环境；发布到杭州前阅读 [部署与运维](docs/deployment.md) 和 [移动端发布](docs/mobile-release.md)。接手项目请先读 [工作交接](docs/handoff.md)。

## 文档目录

- [工作交接](docs/handoff.md) —— **接手必读**：当前状态、关键决策、已知限制、待办
- [产品功能与验收](docs/product.md)
- [系统架构](docs/architecture.md)
- [开发与测试](docs/development.md)
- [接口约定](docs/api.md)
- [部署与运维](docs/deployment.md)
- [移动端发布](docs/mobile-release.md)
- [前端评审报告](docs/frontend-review-wechat-standard.md) —— 按微信级企业标准的全量评审（原始记录）
- [前端修复记录](docs/frontend-fixes.md) —— 上述评审问题的逐项修复说明

## 开发入口

```bash
# 在仓库根目录启动本地数据库
docker compose -f infra/local/compose.yaml up -d postgres
```

前后端改动提交前，执行一次全量校验：

```bash
npm run verify
```

数据库初始化、服务启动和分模块测试命令见 [开发与测试](docs/development.md)。生产环境使用独立密钥和数据库；不要将真实凭据提交到仓库。
