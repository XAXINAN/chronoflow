# 统一公告体系设计：软件更新作为公告类型

## 背景与目标

原有“软件更新”弹窗是为更新单独实现的一套界面，应用公告是另一套界面，两者同时存在会产生两套优先级、两套弹出时机和重复提示。

本设计把公告作为唯一面向用户的全局通知载体。软件更新不再拥有独立弹窗，而是公告的一种类型（`kind=software_update`）：管理端可以发布这种公告，客户端在同一个公告弹窗里展示版本内容，并提供真正的应用内下载、暂停、继续和安装能力。

## 范围

- 服务端公告模型、公开查询、管理端发布与列表增加公告类型。
- 管理后台公告发布页支持选择“普通公告 / 软件更新”。
- 移动端删除独立的更新弹窗，统一由公告宿主选择和渲染公告；软件更新公告直接操作现有更新能力。
- `/app/version` 继续作为版本号、下载地址、哈希、差量包等**技术元数据**来源，不改返回结构。它不是展示层公告，不能自行弹出窗口。
- 不修改 Android 原生下载、差量合成、签名和安装模块。

## 数据模型

`app_announcements` 增加：

```sql
kind character varying(32) NOT NULL DEFAULT 'notice'
CHECK (kind IN ('notice', 'software_update'))
```

`database/schema.sql` 是全量基线，同时为现有数据库执行一次等价、可重复的 `ALTER TABLE`；不引入迁移框架。

`GET /app/announcements` 和管理端列表返回 `kind`。公开列表排序为：`software_update` 优先，其后按 `critical`、`warning`、`info`，同级按 `id DESC`。版本范围、过期时间、启用状态继续由现有 SQL 过滤。

`POST /admin/announcements` 接收 `kind`，缺省为 `notice`。`software_update` 公告的动作由客户端更新能力提供，不再使用 `action_label`/`action_url`；这两个字段对软件更新公告必须为空。标题、正文、级别、版本范围和 `dismissible` 语义保持适用。

## 管理端

公告表单增加类型选择。选择“软件更新”时隐藏并清空外链按钮字段，保留标题、正文、级别、目标版本和是否允许稍后关闭。列表显示公告类型。发布软件更新公告前，发布流程仍须先上线新版 `app_version.json`，再以 `max_version_code` 等字段限定接收的旧版本。

## 移动端

`AppAnnouncement` 增加 `kind: 'notice' | 'software_update'`，服务层对旧服务端缺失 `kind` 的情况按 `notice` 处理。

`useAppUpdateController` 只负责版本技术信息、下载状态和安装动作，不再持有“更新弹窗是否可见”的状态。启动时照常获取 `/app/version` 并暴露 `updateChecked`，但检测到新版本本身不弹任何窗口；只有存在匹配的 `software_update` 公告且本机版本确实低于服务端版本时，才显示更新公告。

公告选择使用纯函数，按服务端顺序遍历未关闭的公告：

1. 普通公告直接可展示。
2. 软件更新公告在首次版本检查完成前返回“等待”；检查完成后仅当 `updateInfo.version_code > 当前 versionCode` 才可展示，否则跳过并继续找下一条。

`AppAnnouncementHost` 是唯一挂载在根层的公告宿主；`AnnouncementModal` 是唯一全局 `Modal`。删除 `features/updates/AppUpdateDialog.tsx` 和 `features/updates/SoftwareUpdate.tsx`。对 `software_update` 公告，统一弹窗展示公告的标题、正文、类型/级别，以及由纯展示函数生成的更新状态：预计传输量、进度、暂停/继续/重新下载/立即安装按钮；主操作调用现有更新控制器，次操作“稍后/后台下载”关闭当前公告。普通公告继续使用官方外链按钮。点击软件更新公告的主按钮必须走应用内更新，不得打开外部浏览器。

关闭一条公告只在本进程内记住，之后按顺序显示下一条符合条件的公告。

## 验证重点

- 公开公告查询返回 `kind`，软件更新公告排在普通公告之前，版本范围过滤仍正确。
- 管理端只能创建受支持的 `kind`，软件更新公告不能携带外链字段。
- 普通公告仍可展示和打开官方链接；软件更新公告在更新可用时显示，已是最新版本时跳过。
- 软件更新公告的按钮在 idle、downloading、paused、failed、complete 状态下分别映射到开始、暂停、继续、重新下载、立即安装，并确实调用更新控制器。
- 版本检查尚未完成时不会提前显示软件更新公告，也不会被后面的普通公告抢先显示。
