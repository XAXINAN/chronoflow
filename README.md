# 时纪流 ChronoFlow

时纪流是面向个人的日程与待办应用，包含移动端、管理后台、Java 业务服务和 Python AI 服务。本仓库的文档描述**当前工作区代码**；工作区可能包含尚未部署的修改，不能据此判断线上版本。

| 模块 | 目录 | 职责 |
| --- | --- | --- |
| 移动端 | `app/frontend/mobile` | 日历、日程、待办、账户和租户申请 |
| 管理后台 | `app/frontend/admin` | 平台、租户、组织及人员管理 |
| 业务 API | `app/backend/java` | 账户、认证、日程、待办及管理 API |
| AI API | `app/backend/python` | 可配置启用的对话、流式输出和工具 |
| 基础设施 | `infra` | PostgreSQL、杭州 Compose 与 Nginx 配置 |

完整工作区的 `docs/` 包含开发、架构、部署、移动端发布及工作交接资料；仅导出源码目录的版本可能不含该目录。上线前应获取并核对对应版本的完整文档。

## 开发入口

```bash
# 在仓库根目录启动本地数据库
docker compose -f infra/local/compose.yaml up -d postgres
```

准备 Node.js 22 的最新维护版本和 npm，安装前端依赖后可分别执行模块检查：

```bash
npm --prefix app/frontend/admin run verify
npm --prefix app/frontend/mobile run verify
```

以上只验证前端。Java 使用 `app/backend/java/mvnw`；Python 测试入口为 `app/backend/python` 下的 `python -m unittest discover -s tests`。Java 集成测试需要隔离的 PostgreSQL 测试容器，Python 测试依赖 `requirements-test.txt`；发布前还需验证数据库迁移、外部服务和移动端安装包。`database/schema.sql` 仅用于初始化新建空库，不要直接用于覆盖已有数据。生产环境使用独立密钥和数据库；不要将真实凭据提交到仓库。
