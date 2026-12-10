# 组织与部门功能验收记录

适用范围：当前工作区代码和隔离测试库，不代表已部署或真实服务商验收。需求来源为本任务的《组织与部门管理需求说明》。

| 需求 | 当前实现与自动化证据 | 尚需验证 |
| --- | --- | --- |
| 创建组织、一级部门及初始主管理员 | `organizationWorkflowUsesPublicDepartmentIdsAcrossHttpEndpoints` 覆盖实际 HTTP 创建和申领 | 真实短信链路；浏览器创建与申领联调见下文 |
| 多级部门与管理范围 | `departmentManagementAppliesScopeAndHighRiskPermissions`、`departmentRecoveryAndTreeChangesEnforceAuthorityAndPreserveHistory` | 复杂组织规模和移动后的交互验收 |
| Excel 成员导入与凭证规则 | `excelImportCreatesValidRowsWithoutExposingPasswords`、`departmentClaimsLockAfterFiveFailuresAndEnforcePersonBinding` | 密码线下交付；浏览器上传联调见下文 |
| 同组织同工号及跨组织身份 | `independentDepartmentClaimsSupportMultipleOrganizationsAndPreserveOtherIdentity`、`concurrentClaimsForSameOrganizationNumberHaveOnlyOneOwner`；前者断言不同组织的公开部门 ID 可以重复 | 多设备并发和线上数据验收 |
| 管理员身份、后台登录和高危操作 | `departmentAdminLoginRequiresExistingManagerIdentity`、`departmentPasswordLoginRequiresSmsSetupAndLocksRepeatedFailures`、`departmentManagementAppliesScopeAndHighRiskPermissions`、`onlyPrimaryAdministratorsCanMintAdministratorAccounts`（后增加的管理员不能创建管理员账号或提升成员） | 真实短信；浏览器登录联调见下文 |
| 组织内容与反馈 | `organizationContentRequiresAllAudiencePermissionsAndTracksIndividualCompletion`、HTTP 工作流测试覆盖可见范围和解绑后的权限 | 移动端真机展示和组织数据规模验收 |
| 主管理员交接与恢复 | `departmentManagementAppliesScopeAndHighRiskPermissions`、`departmentRecoveryAndTreeChangesEnforceAuthorityAndPreserveHistory`、`platformCanRecoverRootOnlyAfterSuccessorClaims` | 通知在移动端的真实显示和管理员恢复操作流程 |
| 账号撤销、组织注销与审计 | `accountRevocationAndOrganizationCancellationDoNotAffectOtherIdentities`（含注销后内容失效、可见范围清空、管理员站内通知）、`postAddedAdministratorsMustHandOverPrimaryBeforeSelfUnbindAndLoginErrorsAreDistinct`（管理员自行解绑须先交接、登录错误区分）和部门层级测试 | 实际组织数据的保留和注销运维流程 |
| 旧库增量升级 | `DepartmentMigrationTest` 在 PostgreSQL 17 的隔离旧结构中验证既有租户、成员关系与负责人不被自动转换 | 对目标环境副本做数据盘点、备份和迁移演练；现有旧关系的业务迁移策略待确认 |

完整 Java 回归使用 `cd app/backend/java && ./mvnw test`。管理后台构建使用 `cd app/frontend/admin && npm run build`；移动端类型检查使用 `cd app/frontend/mobile && npm run typecheck`。上述检查不替代浏览器、模拟器或真实短信服务的验证。增量脚本不应直接应用到已按新结构初始化的数据库。

组织内容、反馈、审计及通知使用按 ID 的游标分页；`paginationFiltersScopeBeforeLimitingAndUsesStableCursors` 覆盖超过 500 条无权限记录时的过滤及翻页。浏览器和移动设备上的连续翻页仍需交互验收。

2026-12-09 在独立 PostgreSQL 容器、Java 服务和隔离 Chrome 配置中完成后台浏览器联调：平台账号登录、创建组织、通过个人账号申领初始管理员、部门管理员验证码登录、发布待办及其可见性；另验证 Excel 上传部分成功及成员申领后管理员强制解绑。联调使用开发验证码，不证明真实短信服务可用。期间修复了切回部门管理时成员状态未刷新的问题。临时服务和数据库已停止。

## 2026-12-09 缺口修复与浏览器联调

对照《组织与部门管理需求说明》逐条核对当前代码后，修复以下问题：

| 级别 | 问题 | 修复 |
| --- | --- | --- |
| 高 | `POST …/departments/{department}/accounts` 接受 `administrator=true` 时只校验普通管理范围，后增加的管理员可自行创建管理员账号，绕过“增加管理员须高危权限” | 创建管理员账号改为按高危操作校验（仅本部门或上级主管理员）；`onlyPrimaryAdministratorsCanMintAdministratorAccounts` 覆盖 |
| 中 | 后增加的管理员可在 App 自行解绑，使部门短暂失去全部管理员，与“主管理员交接后方可解绑”的意图不一致 | 自行解绑新增交接校验；管理员权限被撤销后仍可按普通成员解绑；`postAddedAdministratorsMustHandOverPrimaryBeforeSelfUnbindAndLoginErrorsAreDistinct` 覆盖 |
| 中 | 管理后台成员列表请求 `/department-admin/organizations/{tenant}/departments/{id}`（不存在的路径），账号表格始终为空并显示 “Not Found” | 改为 `/accounts`；浏览器联调确认列表和操作按钮正常 |
| 低 | 部门管理员验证码登录把“验证码错误”和“无管理员身份”都返回 403 | 验证码错误返回 401，无管理员身份返回 403 |
| 低 | 注销组织不处理组织内容和可见范围，也不通知受影响的管理员；一级部门没有主管理员时无法注销 | 注销时使内容失效、清空可见范围、通知管理员；不再依赖一级部门主管理员记录 |
| 低 | 部门工作台界面无法增加或撤销管理员，撤销成员账号的操作被前端隐藏 | 增加/撤销管理员按钮、按权限显示的危险操作、危险操作二次确认说明 |

验证结果：`./mvnw test` 51 项通过（新增 2 项、修订 2 项既有断言）；管理后台 `npm run build` 与 `node tests/organizations.test.mjs` 通过；移动端 `npm run typecheck` 通过。另在独立 PostgreSQL 容器、Java 服务和隔离 Chrome 配置中完成浏览器联调：平台登录与创建组织、个人账号申领一级主管理员、部门管理员验证码登录、多组织部门选择、授予/撤销管理员、创建下级部门、危险操作二次确认与短信验证；并通过接口验证后增加的管理员创建管理员账号返回 403、自行解绑返回 409、注销组织后身份失效且收到站内通知。联调使用开发验证码和临时数据库，临时服务已停止，不证明真实短信服务可用。

## 2026-12-09 Android 模拟器联调

使用独立 Android 模拟器、测试包和临时数据库，从个人账号登录后在 App 中申领成员身份，确认组织待办显示并可标记完成；提交管理员反馈后，以开发验证码完成本人解绑，确认部门身份和待办从页面消失。该测试使用开发短信验证码，不代表真实短信服务或实体设备已完成验收。
