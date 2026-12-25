# 时纪流 ChronoFlow

> 文档版本：1.0

时纪流是面向个人的日程与待办应用，包含移动端、管理后台和按业务域划分的后端模块（含 `ai` 模块）。本仓库的文档描述**当前工作区代码**；工作区可能包含尚未部署的修改，不能据此判断线上版本。

| 模块 | 目录 | 职责 |
| --- | --- | --- |
| 移动端 | `app/frontend/mobile` | 日历、日程、待办和账户 |
| 管理后台 | `app/frontend/admin` | 平台管理员、个人账户及审计管理 |
| 后端模块 | `app/backend` | `common`、`attachment`、`auth`、`event`、`todo`、`platform`、`admin`、`server`（Java/Maven）与 `ai`（Python/FastAPI，快捷识别）；全部随全量部署启动，职责与依赖见 [`app/backend/README.md`](app/backend/README.md) |
| 基础设施 | `infra` | PostgreSQL、杭州 Compose 与 Nginx 配置 |

## 文档

文档总览见 [docs/README.md](docs/README.md)：

- [产品需求说明](docs/产品需求说明.md)
- [技术需求说明](docs/技术需求说明.md)（含接口契约、开发与测试附录）
- [技术需求分析](docs/技术需求分析.md)
- [技术设计分析](docs/技术设计分析.md)（含敏感数据加密设计、部署与运维设计）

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

以上只验证前端。后端在 `app/backend` 根目录使用 `./mvnw`（`./mvnw test` 跑全部 Maven 模块）；`ai` 模块测试入口为 `app/backend/ai` 下的 `python -m unittest discover -s tests`。Java 集成测试需要隔离的 PostgreSQL 测试容器，Python 测试依赖 `requirements-test.txt`；发布前还需验证数据库初始化、外部服务和移动端安装包。`database/schema.sql` 仅用于初始化新建空库，不要直接用于覆盖已有数据。生产环境使用独立密钥和数据库；不要将真实凭据提交到仓库。
