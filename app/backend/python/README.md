# Python 服务

本模块提供日程和待办快捷识别。用户身份和业务数据由 Java 服务管理。全项目首版数据库结构位于 `../../../database/schema.sql`，仅用于初始化新建空库。

日程和待办编辑页使用 `/ai/quick-entry`，接口要求用户登录并配置 `DASHSCOPE_API_KEY`。文字和文件内容在一次模型请求中一起识别；包含图片时使用 `QWEN_VISION_MODEL`（留空时使用 `QWEN_MODEL`，须支持视觉输入）。用户确认后再填入表单。

运行 `python -m unittest discover -s tests -v` 执行测试。Python 使用与 Java 相同的 JWT 密钥，并验证账户状态及令牌撤销记录。
