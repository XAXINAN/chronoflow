# 服务端 Skill 目录

每个 Skill 放在本目录的独立子目录中，以 `SKILL.md` 命名。文件必须以 YAML frontmatter 开头，包含 `name` 和 `description`；名称使用小写字母、数字及单个连字符，且不超过 64 个字符。服务通过 `AGENT_SKILLS_DIR` 可指定其他目录；未配置时扫描此目录。Skill 由服务端管理，不由移动端用户上传或启用。

```text
skills/
└── calendar-helper/
    └── SKILL.md
```

名称必须在扫描目录内唯一；重复名称会使加载失败，避免目录描述与实际加载内容不一致。显式设置的 `AGENT_SKILLS_DIR` 必须是已存在的目录，否则处理 AI 请求时加载失败。加载与字段校验以 `app/agent/configuration.py` 为准；配置外部 MCP 时应只授予预期权限。

`AGENT_MCP_CONNECTIONS_JSON` 必须为对象数组；可用布尔值 `"enabled": false` 禁用某项。非对象条目或非布尔的 `enabled` 会导致配置加载失败。
