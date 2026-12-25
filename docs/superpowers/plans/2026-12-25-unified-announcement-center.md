# 统一公告体系（软件更新公告类型）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 删除独立的软件更新弹窗，让软件更新成为公告的一种正式类型，并在公告弹窗内完成应用内下载、暂停、继续和安装。

**Architecture:** 服务端 `app_announcements.kind` 区分 `notice` 与 `software_update`，管理端直接发布；客户端 `AppAnnouncementHost` 统一选取公告并交给唯一的 `AnnouncementModal`，`software_update` 类型复用现有更新控制器，`/app/version` 仅提供技术元数据。

**Tech Stack:** Java 21 / Spring Boot / JdbcTemplate，React + Vite 管理后台，Expo React Native / TypeScript，PostgreSQL，Node test runner。

**Spec:** [统一公告体系设计](../specs/2026-12-25-unified-announcement-center-design.md)

## Global Constraints

- 只新增 `kind` 字段，不改变 `/app/version` 的响应结构。
- `kind IN ('notice', 'software_update')`，缺省 `notice`；`software_update` 不接受 `action_label`、`action_url`。
- 公开公告保持版本范围、过期时间、启用状态过滤，排序为 `software_update` 在前，其后 `critical`、`warning`、`info`，同级 `id DESC`。
- 软件更新公告的主操作必须调用现有应用内更新控制器，不得打开外部浏览器。
- 不修改 Android 原生下载、差量合成、签名、安装代码。
- 版本号升级为 `0.0.10` / `versionCode 11`；保留官网直装包的应用内更新器。
- 写测试后再改生产代码；不提交未跟踪的 `COMPLIANCE-AUDIT-2026-12-24.md`。

## Review Focus

- 软件更新公告已匹配但本机已是最新版本：必须跳过它，不能无限等待或弹出旧消息。
- 首次 `/app/version` 检查未完成：不得先弹后面的普通公告，也不能把更新公告误判为过期。
- 普通公告和软件更新公告同时存在：只显示一个 Modal，关闭后按服务端顺序显示下一条。
- 软件更新处于 `downloading`、`paused`、`failed`、`complete`：主按钮文案与动作必须分别对应继续/暂停/重新开始/安装。
- 非管理员不能发布软件更新公告；系统公告的外链白名单仍然生效。

---

### Task 1: 服务端公告类型与数据库基线

**Files:**
- Modify: `database/schema.sql`
- Modify: `app/backend/admin/src/main/java/com/chronocloud/chronoflow/admin/controller/AnnouncementController.java`
- Modify: `app/backend/admin/src/test/java/com/chronocloud/chronoflow/admin/controller/AnnouncementControllerTest.java`

**Interfaces:**
- Produces: `GET /app/announcements` 每项包含 `kind`；`GET /admin/announcements` 包含 `kind`；`POST /admin/announcements` 接受 `kind`。
- Produces DB 列：`app_announcements.kind varchar(32) NOT NULL DEFAULT 'notice' CHECK (kind IN ('notice','software_update'))`。

- [ ] **Step 1: 写失败测试**

在 `AnnouncementControllerTest` 增加：
- `unknownAnnouncementKindIsRejected`：以 `kind=other`、合法 title/body 调用 `create`，断言 `ApiException.Kind.UNPROCESSABLE` 且 `verifyNoInteractions(jdbc)`。
- `softwareUpdateAnnouncementDoesNotAcceptExternalAction`：`kind=software_update` 且带官方 `action_url`/`action_label`，断言 `UNPROCESSABLE`。

- [ ] **Step 2: 运行测试确认失败**

在 `app/backend` 执行 `JAVA_HOME=$HOME/.local/chronoflow-tools/jdk ./mvnw -pl admin -am -Dtest=AnnouncementControllerTest test`（如 Maven 缓存缺失，先修复 wrapper 分发并重试同一命令）。预期两个新测试因当前未校验 `kind` 而失败。

- [ ] **Step 3: 修改数据库基线**

在 `database/schema.sql` 的 `app_announcements` 中，在 `level` 后增加：
`kind character varying(32) NOT NULL DEFAULT 'notice' CHECK (kind IN ('notice','software_update')),`

- [ ] **Step 4: 修改 `AnnouncementController`**

`active` 查询增加 `kind`，排序改为：
`ORDER BY CASE kind WHEN 'software_update' THEN 0 ELSE 1 END, CASE level WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, id DESC LIMIT 5`

管理端 `list` 增加 `kind`。`create` 读取 `kind`（缺省 `notice`），校验仅允许 `notice`、`software_update`；当 `kind=software_update` 时，若 `action_label` 或 `action_url` 非空抛出 `ApiException.unprocessable("软件更新公告不需要外链动作")`，并把两字段写为 null。`INSERT` 增加 `kind` 参数。

- [ ] **Step 5: 运行测试确认通过**

执行同 Step 2 命令，Admin 模块测试全绿；同时执行 `python3 scripts/check-backend-modules.py` 确认模块边界。

- [ ] **Step 6: 提交**

`git add database/schema.sql app/backend/admin/src/main/java/com/chronocloud/chronoflow/admin/controller/AnnouncementController.java app/backend/admin/src/test/java/com/chronocloud/chronoflow/admin/controller/AnnouncementControllerTest.java && git commit -m "Add software update announcement kind"`

---

### Task 2: 管理后台公告类型发布

**Files:**
- Modify: `app/frontend/admin/src/features/announcements/api.ts`
- Modify: `app/frontend/admin/src/features/announcements/Announcements.tsx`
- Test: `app/frontend/admin/tests/announcements-api.test.mjs`（新建）

**Interfaces:**
- Consumes: Task 1 的 `kind` API。
- Produces: `AdminAnnouncement.kind: 'notice' | 'software_update'`；`createAnnouncement(input)` 的 `input.kind` 同类型。

- [ ] **Step 1: 写 API 失败测试**

新建测试用 `globalThis.fetch` 假响应：调用 `createAnnouncement({kind:'software_update', title:'新版本', body:'修复…', level:'info', dismissible:true, action_label:'', action_url:'', min_version_code:3, max_version_code:10})`，断言请求体包含 `kind:'software_update'` 且方法为 POST。运行 `npm --prefix app/frontend/admin run test -- tests/announcements-api.test.mjs` 或完整 admin test；若 api 模块封装不便 mock，按 `platform-api.test.mjs` 现有方式实现。

- [ ] **Step 2: 修改 API 类型与表单**

`api.ts` 增加 `AnnouncementKind` 类型、列表项 `kind`、创建入参 `kind`。
`Announcements.tsx` 表单 state 增加 `kind:'notice' | 'software_update'`，初始 `'notice'`；类型下拉选项“普通公告 / 软件更新”；`kind === 'software_update'` 时隐藏动作按钮文字和官方链接，并确保提交 `action_label:''`、`action_url:''`；表格增加“类型”列并显示“普通公告 / 软件更新”。提交前保留既有标题/正文校验。

- [ ] **Step 3: 验证**

运行 `npm --prefix app/frontend/admin run typecheck && npm --prefix app/frontend/admin run test && npm --prefix app/frontend/admin run build`，要求全部通过。若缺少依赖先按锁文件安装。

- [ ] **Step 4: 提交**

`git add app/frontend/admin/src/features/announcements app/frontend/admin/tests/announcements-api.test.mjs && git commit -m "Manage software update announcements in admin"`

---

### Task 3: 移动端公告类型与纯选择逻辑

**Files:**
- Modify: `app/frontend/mobile/src/features/announcements/announcementService.ts`
- Modify: `app/frontend/mobile/src/features/announcements/useAnnouncements.ts`
- Create: `app/frontend/mobile/src/features/announcements/announcementSelection.ts`
- Modify: `app/frontend/mobile/tests/announcement.test.mjs`
- Create: `app/frontend/mobile/tests/announcement-selection.test.mjs`

**Interfaces:**
- Produces:
```ts
export type AnnouncementKind = 'notice' | 'software_update';
export type AppAnnouncement = {
  id: number; kind: AnnouncementKind; level: 'info'|'warning'|'critical';
  title: string; body: string; dismissible: boolean;
  action_label?: string|null; action_url?: string|null;
};
export function selectAnnouncement(
  items: AppAnnouncement[],
  context: { versionCode: number; updateChecked: boolean; updateInfo: { version_code: number } | null },
): { status: 'ready'; announcement: AppAnnouncement } | { status: 'pending' } | { status: 'none' };
```
- `useAnnouncements` 改为返回 `{ items: AppAnnouncement[]; dismiss: (id: number) => void }`，`items` 已过滤本次进程已关闭的公告；`dismiss(id)` 仅对 `dismissible` 公告生效。

- [ ] **Step 1: 写失败测试**

`announcement.test.mjs` 的假响应补 `kind:'software_update'`，断言 `getAnnouncements` 保留类型；另一条不含 `kind` 的响应断言归一化为 `'notice'`。
`announcement-selection.test.mjs` 覆盖：普通公告直接 ready；有软件更新但 `updateChecked=false` 返回 pending；检查完成且 `updateInfo.version_code > versionCode` 返回软件更新；已是最新版本则跳过软件更新并返回后面的普通公告；全部不符返回 none。

- [ ] **Step 2: 运行测试确认失败**

在 `app/frontend/mobile` 执行 `npm test -- tests/announcement.test.mjs tests/announcement-selection.test.mjs`（实际命令使用项目 test 脚本的 Node 选项）。预期新断言失败或模块不存在。

- [ ] **Step 3: 实现服务归一化、纯选择函数和 hook**

`announcementService.ts` 对每项：`kind = item.kind === 'software_update' ? 'software_update' : 'notice'`，保留其他字段。
`announcementSelection.ts` 按给定顺序遍历：普通公告返回 ready；软件更新公告先检查 `updateChecked`，未完成返回 pending；完成且 `updateInfo && updateInfo.version_code > versionCode` 返回 ready，否则继续下一条；遍历完返回 none。
`useAnnouncements.ts` 返回过滤后的 `items`，并暴露按 id 记录关闭的 `dismiss`。

- [ ] **Step 4: 运行测试确认通过**

运行指定两个测试，随后运行移动端完整测试。

- [ ] **Step 5: 提交**

`git add app/frontend/mobile/src/features/announcements/announcementService.ts app/frontend/mobile/src/features/announcements/useAnnouncements.ts app/frontend/mobile/src/features/announcements/announcementSelection.ts app/frontend/mobile/tests/announcement.test.mjs app/frontend/mobile/tests/announcement-selection.test.mjs && git commit -m "Add typed announcements and selection"`

---

### Task 4: 更新控制器移除独立弹窗状态，生成统一展示状态

**Files:**
- Modify: `app/frontend/mobile/src/features/updates/useAppUpdateController.ts`
- Create: `app/frontend/mobile/src/features/updates/updateAnnouncement.ts`
- Create: `app/frontend/mobile/tests/update-announcement.test.mjs`

**Interfaces:**
- Produces `useAppUpdateController` 返回值去掉 `updateVisible`、`setUpdateVisible`；新增 `updateChecked: boolean`。保留 `updateInfo`、`downloadStatus`、`plannedDownloadBytes`、`downloadAppUpdate`、`installAppUpdate`、`checkAppUpdate`、`appUpdateBusy`。
- Produces:
```ts
export type UpdateAnnouncementPresentation = {
  primaryAction: 'start' | 'pause' | 'install';
  primaryLabel: string;
  secondaryLabel: '后台下载' | '稍后';
  progressText: string;
  percent: number;
  showProgress: boolean;
  error: string;
};
export function updateAnnouncementPresentation(
  info: UpdateInfo, status: UpdateStatus, plannedBytes: number,
): UpdateAnnouncementPresentation;
```

- [ ] **Step 1: 写失败测试**

`update-announcement.test.mjs` 用完整 fake `UpdateInfo`/`UpdateStatus` 断言：
idle → `下载更新` + `预计下载 12.0 MB（差量更新）`；downloading 50% → `暂停下载` + `后台下载` + showProgress；paused → `继续下载` + `稍后`；failed → `重新下载` + error 保留；complete → `立即安装` + `更新已准备好`。大包按 MB 四舍五入，小包保留一位小数。

- [ ] **Step 2: 运行测试确认失败**

执行 `node --experimental-strip-types --test tests/update-announcement.test.mjs`，预期找不到模块。

- [ ] **Step 3: 实现纯展示函数**

把原 `SoftwareUpdate.tsx` 中 `formatBytes`、状态分支、进度/差量/百分比生成逻辑迁入 `updateAnnouncement.ts`。`showProgress` 仅在 downloading/paused/complete 为 true；`error` 仅在 failed 时返回 `status.error`；百分比上限 100。

- [ ] **Step 4: 修改控制器**

删除 `updateVisible`、`setUpdateVisible`、`downloadStartedHere` 以及所有仅用于控制旧弹窗隐藏的分支；新增 `updateChecked` 状态（`updateSupported=false` 时初始为 true），在 `checkAppUpdate` 的 `finally` 设为 true。`autoInstallWhenReady` 自动安装逻辑保留，不依赖弹窗状态。启动自动检查仍执行，但只设置元数据/状态，不弹窗。

- [ ] **Step 5: 验证**

运行 `update-announcement.test.mjs` 通过；`grep -R 'updateVisible\\|setUpdateVisible\\|downloadStartedHere' app/frontend/mobile/src` 无结果；类型检查通过（此时旧组件会因缺少属性报错，下一任务同步修正）。

- [ ] **Step 6: 提交**

`git add app/frontend/mobile/src/features/updates/useAppUpdateController.ts app/frontend/mobile/src/features/updates/updateAnnouncement.ts app/frontend/mobile/tests/update-announcement.test.mjs && git commit -m "Move update presentation out of popup"`

---

### Task 5: 唯一公告弹窗与公告宿主替换独立更新弹窗

**Files:**
- Modify: `app/frontend/mobile/src/features/announcements/AnnouncementModal.tsx`
- Create: `app/frontend/mobile/src/features/announcements/AppAnnouncementHost.tsx`
- Delete: `app/frontend/mobile/src/features/updates/AppUpdateDialog.tsx`
- Delete: `app/frontend/mobile/src/features/updates/SoftwareUpdate.tsx`
- Modify: `app/frontend/mobile/src/app/AppContent.tsx`
- Modify: `app/frontend/mobile/tests/update-startup.test.mjs`
- Modify: `app/frontend/mobile/tests/announcement.test.mjs`
- Create: `app/frontend/mobile/tests/announcement-modal.test.mjs`

**Interfaces:**
- `AnnouncementModal` props：`announcement: AppAnnouncement; onDismiss: () => void; update?: { info: UpdateInfo; status: UpdateStatus; plannedBytes: number; onStart: () => void; onPause: () => void; onInstall: () => void }`。
- `AppAnnouncementHost` props：`{ update: ReturnType<typeof useAppUpdateController>; enabled: boolean; versionCode: number }`。
- `AppContent` 在加载、失败、登录前、主界面四处挂载 `<AppAnnouncementHost update={updateController} enabled=... versionCode={APP_VERSION_CODE}/>`，变量名 `announcementOverlay`。

- [ ] **Step 1: 写失败渲染测试**

使用已安装的 `react-test-renderer` 与 React Native 最小 stub 渲染真实 `AnnouncementModal`：软件更新 idle 按钮“下载更新”点击调用 `onStart` 且不调用 `Linking.openURL`；downloading 点击“暂停下载”调用 `onPause`；complete 点击“立即安装”调用 `onInstall`；“稍后/后台下载”调用 `onDismiss`。普通公告仍点击外链调用 `Linking.openURL`。`dismissible=false` 时不渲染次按钮。

- [ ] **Step 2: 运行测试确认失败**

运行新测试，预期因当前公告弹窗无法渲染更新控件或缺少按钮而失败。

- [ ] **Step 3: 实现统一 `AnnouncementModal` 与 `AppAnnouncementHost`**

`AnnouncementModal` 使用 `updateAnnouncementPresentation` 渲染软件更新公告的进度、错误、主按钮；`software_update` 主按钮依次调用 `onStart`/`onPause`/`onInstall`，次按钮显示 `后台下载`/`稍后` 并调用 `onDismiss`，`onRequestClose` 仅在 `dismissible` 时关闭；普通公告保留现有外链按钮与级别标题。`AppAnnouncementHost` 调用 `useAnnouncements` 和 `selectAnnouncement`；pending/none 返回 null；ready 的软件更新必须同时有 `updateInfo.version_code > versionCode` 才传给 `AnnouncementModal`，`status` 用 `boundDownloadStatus` 绑定当前版本元数据；回调分别接下载、暂停、安装控制器。删除两个旧更新弹窗文件，并全局替换 AppContent 的旧引用。

- [ ] **Step 4: 更新接线测试**

`update-startup.test.mjs` 改为断言导入并使用 `AppAnnouncementHost`、四个 `announcementOverlay` 挂载点，仍检查不再在 `AppModalHost` 中出现更新弹窗；`announcement.test.mjs` 改为检查 `AppAnnouncementHost` 使用 `AnnouncementModal` 与 `useAnnouncements`，并断言两个旧弹窗文件不存在。

- [ ] **Step 5: 验证**

在 `app/frontend/mobile` 运行 `npm run verify`，要求 typecheck + 全部测试通过，且 `grep -R 'SoftwareUpdate.tsx\\|AppUpdateDialog\\|updateVisible' src tests` 无旧弹窗引用（`SoftwareUpdateAnnouncement` 或纯展示文件命名不算）。

- [ ] **Step 6: 提交**

`git add -A app/frontend/mobile/src/features/announcements app/frontend/mobile/src/features/updates app/frontend/mobile/src/app/AppContent.tsx app/frontend/mobile/tests && git commit -m "Unify update flow into announcements"`

---

### Task 6: 版本号、文档与发布验证

**Files:**
- Modify: `app/frontend/mobile/app.json`
- Modify: `docs/技术设计分析.md`
- Modify: `app/backend/server/src/main/resources/app_version.json`（构建完成后填真实哈希）
- Modify: `app/frontend/admin/public/index.html`
- Modify: `app/frontend/admin/public/product.html`

**Interfaces:**
- Consumes: Tasks 1–5。
- 发布版本：`0.0.10` / `versionCode 11`。

- [ ] **Step 1: 更新版本与文档**

`app.json` 的 `version` 改 `0.0.10`、`versionCode` 改 `11`。在 `docs/技术设计分析.md` 的应用内更新段落补充：更新由 `software_update` 公告触发并显示在同一公告弹窗内，`/app/version` 仅作技术元数据。

- [ ] **Step 2: 全量验证**

按资源限制串行运行：移动端 `npm run verify`、管理后台 `npm run verify`、Admin 后端测试 `./mvnw -pl admin -am -Dtest=AnnouncementControllerTest test`、`python3 scripts/check-backend-modules.py`、`npm run check:rules`。

- [ ] **Step 3: 构建与上线**

先备份生产数据库并执行 `ALTER TABLE app_announcements ADD COLUMN IF NOT EXISTS kind varchar(32) NOT NULL DEFAULT 'notice';` 与带名称的 CHECK 约束（先判断是否已存在）。构建并部署新版 server 镜像、管理后台静态资源；以 `CHRONOFLOW_STORE_BUILD=0` 构建签名 Android APK，生成 0.0.10 完整包和旧版本差量包并上传；更新 `app_version.json` 与官网下载页。最后通过管理端发布一条 `kind=software_update`、`max_version_code=10` 的更新公告。

- [ ] **Step 4: 上线验证**

确认 `/api/app/version` 为 0.0.10/11；`/api/app/announcements?platform=android&version_code=10` 返回 `kind=software_update`，`version_code=11` 不再返回它；APK 下载 URL 的哈希/大小/签名正确；`/api/health`、`/api/ready` 和三个容器 healthy；GitHub `main` 已推送。

- [ ] **Step 5: 提交**

提交版本、元数据和发布页改动，并推送到 GitHub `main`。
