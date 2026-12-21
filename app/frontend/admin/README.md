# 管理后台

React / Vite 管理后台提供平台管理员工作区。代码按职责分层：

- `src/app`：应用装配、工作台与登录会话（`useAdminSession`），不写业务规则。
- `src/features/<domain>`：一个领域的界面与控制器，如 `accounts`、`audit`；`api.ts` 收敛接口路径与响应校验，纯规则文件可单测。
- `src/shared/components`：跨领域复用组件，如确认弹窗 `confirm.tsx`、共享模态框 `modal.tsx` 与页面外壳 `shell.tsx`。
- `src/shared/domain`：纯函数业务规则（权限、会话、分页、校验），必须可单测。
- `src/shared/hooks`：跨领域 React 数据钩子，如统一分页与请求代次的 `usePagedQuery`。
- `src/shared/models`、`src/shared/services`：接口类型与唯一的 HTTP 出口。
- `src/shared/styles`：设计与样式 token。

分层约定和危险操作要求见[系统架构](../../../docs/技术设计分析.md)。开发代理及生产 API 地址见配置文件和环境模板。

> 本文档引用仓库根目录的 `docs/`。导出或推送源码时必须同时包含 `docs/`、`scripts/` 与 `.github/`，否则以下链接在远端不可用；交付范围说明见 `docs/deployment.md` 的「文档交付范围」。

- [本地启动与构建](../../../docs/development.md)
- [技术需求说明](../../../docs/技术需求说明.md)
- [角色和产品范围](../../../docs/产品需求说明.md)
- [API 与认证](../../../docs/api.md)
- [杭州部署](../../../docs/deployment.md)
