# ai — 快捷识别

本模块（Python/FastAPI）是 `app/backend` 的后端业务模块之一，与 `common`、`auth`、`event` 等模块并列，随全量部署一起启动，不是可选组件。它提供日程和待办快捷识别；用户身份和业务数据由 `auth`、`event`、`todo` 等后端模块管理，`ai` 模块只读身份与令牌版本表。全项目首版数据库结构位于 `../../../database/schema.sql`，仅用于初始化新建空库。

日程和待办编辑页使用 `/ai/quick-entry`，接口要求用户登录并配置 `DASHSCOPE_API_KEY`。文字和文件内容在一次模型请求中一起识别；包含图片时使用 `QWEN_VISION_MODEL`（留空时使用 `QWEN_MODEL`，须支持视觉输入）。用户确认后再填入表单。

- **约束**：不获得用户日程、待办及个人资料表的读取权限；使用与业务后端相同的 `JWT_SECRET` 并校验账户状态和令牌版本。
- **验证**：`cd app/backend/ai && python -m unittest discover -s tests -v`（测试依赖见 `requirements-test.txt`）。
- **构建与部署**：`app/backend/ai` 是 `ai` 模块的构建上下文，`Dockerfile` 使用本目录的 `requirements.lock`；它与其他后端模块一起由 `scripts/build-release-images.sh` 构建并随全量部署启动。不参与 Maven reactor 只表示运行时和构建工具不同，不代表可选部署。
