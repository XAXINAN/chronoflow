-- Removes organization, department and legacy tenant data. Back up before applying.
-- Apply after the earlier migrations, in the same release as the updated application.
BEGIN;
DROP FUNCTION IF EXISTS public.purge_department_audits_batch(timestamptz, integer);
DROP TABLE IF EXISTS public.organization_notifications, public.organization_todo_completions,
    public.organization_content_audiences, public.organization_content, public.organization_feedback,
    public.department_audits, public.department_accounts, public.tenant_administrator_identities,
    public.claim_rate_limits, public.tenant_admin_persons, public.organization_memberships,
    public.join_requests, public.memberships, public.organizations, public.tenant_person_roles,
    public.tenant_persons, public.tenants CASCADE;
DELETE FROM public.admin_audits WHERE admin_id IN (SELECT id FROM public.admin_accounts WHERE role <> 'super_admin')
    OR path LIKE '/tenant/%' OR path LIKE '/department-admin/%'
    OR path LIKE '/platform/tenants%' OR path LIKE '/platform/organization%'
    OR path LIKE '/me/tenant%' OR path LIKE '/me/organization%';
DELETE FROM public.audit_logs WHERE tenant_id IS NOT NULL OR action LIKE 'tenant.%' OR action LIKE 'org.%'
    OR action LIKE 'membership.%' OR action LIKE 'person.%' OR action LIKE 'join.%';
DELETE FROM public.revoked_user_tokens AS token
    USING public.admin_accounts AS account
    WHERE account.role <> 'super_admin'
      AND token.token_hash LIKE 'av:' || account.id::text || ':%';
DELETE FROM public.admin_accounts WHERE role <> 'super_admin';
ALTER TABLE public.admin_accounts DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.audit_logs DROP COLUMN IF EXISTS tenant_id;
-- Discard queued codes for removed organization operations before workers restart.
DELETE FROM public.sms_outbox WHERE kind <> 'personal-password';
ALTER TABLE public.sms_outbox DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.department_password_attempts RENAME TO personal_password_attempts;
ALTER INDEX IF EXISTS public.department_password_attempts_subject RENAME TO personal_password_attempts_subject;
ALTER INDEX IF EXISTS public.department_password_attempts_ip RENAME TO personal_password_attempts_ip;
COMMIT;
