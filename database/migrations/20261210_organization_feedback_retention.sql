-- Retention and de-identification contract for organizational feedback
-- (review item 57).
--
-- Organization feedback, department audits and organization notifications are
-- organizational records: they answer "who in this department raised or handled
-- what" and are retained for a bounded period even after the personal account is
-- deleted. The personal account identifiers, however, must not survive deletion.
--
-- Policy implemented here only as database documentation. Enforcement needs an
-- application change (see docs/产品需求说明.md and docs/技术需求说明.md):
--   * organization_feedback.author_user_id is already ON DELETE SET NULL;
--   * the reading path must stop resolving account_id -> tenant_persons.personnel_number
--     once the linked user account no longer exists, and show an anonymous
--     "已注销成员" label instead of the staff/student number;
--   * rows older than the retention window are deleted by the retention job
--     (24 months from created_at for feedback and department audits).
--
-- This file is idempotent: COMMENT ON only, no rows are touched.
--
-- Rollback:
--   COMMENT ON TABLE public.organization_feedback IS NULL;
--   COMMENT ON COLUMN public.organization_feedback.account_id IS NULL;
--   COMMENT ON COLUMN public.organization_feedback.author_user_id IS NULL;
--   COMMENT ON COLUMN public.organization_feedback.message IS NULL;

COMMENT ON TABLE public.organization_feedback IS
    '组织反馈记录。保留策略：自 created_at 起最多保留 24 个月，到期由保留任务删除；个人账号注销后保留反馈正文与处理记录，但不得再通过 account_id 关联到原人员的工号/学号。';

COMMENT ON COLUMN public.organization_feedback.account_id IS
    '提交反馈时的部门账号。仅用于组织内部责任追溯；关联用户账号注销后，读取路径必须显示匿名占位（如“已注销成员”），不得返回 personnel_number。';

COMMENT ON COLUMN public.organization_feedback.author_user_id IS
    '个人用户 ID。用户注销时由 users 外键 ON DELETE SET NULL 置空，置空本身不构成完整匿名化（account_id 仍可回溯工号）。';

COMMENT ON COLUMN public.organization_feedback.message IS
    '反馈正文。组织履职记录，账号注销后保留；管理员提交或转述的第三方个人信息仍按最小化原则处理。';
