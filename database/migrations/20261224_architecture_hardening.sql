-- Architecture review follow-up: version ledger, hot-query indexes, retention
-- support, attachment ownership constraints and stricter encrypted-value checks.
-- Apply after 20261223_seal_sensitive_data.sql while the application is stopped.
BEGIN;

CREATE TABLE IF NOT EXISTS public.schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

-- Existing databases have already applied the earlier dated files manually.
INSERT INTO public.schema_migrations(version) VALUES
    ('20261209_department_accounts'),
    ('20261210_organization_feedback_retention'),
    ('20261210_sms_outbox_and_admin_links'),
    ('20261210_tenant_scoped_relations'),
    ('20261212_event_todo_attachments'),
    ('20261214_retention_purge_functions'),
    ('20261216_tenant_administrator_identities'),
    ('20261218_event_batch_requests'),
    ('20261218_remove_conversations'),
    ('20261219_remove_organization'),
    ('20261220_sensitive_record_payloads'),
    ('20261221_chronoflow_numbers'),
    ('20261222_contact_encryption_storage'),
    ('20261223_seal_sensitive_data'),
    ('20261224_architecture_hardening')
ON CONFLICT (version) DO NOTHING;

-- Account token versions move out of the revocation ledger into typed tables.
CREATE TABLE IF NOT EXISTS public.user_token_versions (
    user_id integer PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    version bigint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.admin_token_versions (
    admin_id integer PRIMARY KEY REFERENCES public.admin_accounts(id) ON DELETE CASCADE,
    version bigint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.user_token_versions(user_id, version)
SELECT split_part(token_hash, ':', 2)::integer, max(split_part(token_hash, ':', 3)::bigint)
FROM public.revoked_user_tokens
WHERE token_hash ~ '^uv:[0-9]+:[0-9]+$'
GROUP BY 1
ON CONFLICT (user_id) DO UPDATE
SET version = GREATEST(public.user_token_versions.version, EXCLUDED.version),
    updated_at = now();
INSERT INTO public.admin_token_versions(admin_id, version)
SELECT split_part(token_hash, ':', 2)::integer, max(split_part(token_hash, ':', 3)::bigint)
FROM public.revoked_user_tokens
WHERE token_hash ~ '^av:[0-9]+:[0-9]+$'
GROUP BY 1
ON CONFLICT (admin_id) DO UPDATE
SET version = GREATEST(public.admin_token_versions.version, EXCLUDED.version),
    updated_at = now();
DELETE FROM public.revoked_user_tokens
WHERE token_hash LIKE 'uv:%' OR token_hash LIKE 'av:%';

-- Idempotency rows need a retention timestamp; JSON documents get typed storage.
ALTER TABLE public.event_batch_requests
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.event_batch_requests
    ALTER COLUMN event_ids TYPE jsonb USING event_ids::jsonb;
ALTER TABLE public.events
    ALTER COLUMN recurrence TYPE jsonb USING recurrence::jsonb;
ALTER TABLE public.events
    ALTER COLUMN skipped_dates TYPE jsonb USING skipped_dates::jsonb;

-- Hot list/filter paths. Single-column indexes covered by these are removed below.
CREATE INDEX IF NOT EXISTS ix_events_user_start ON public.events(user_id, start_at, id);
CREATE INDEX IF NOT EXISTS ix_todos_user_completed_created
    ON public.todos(user_id, completed, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_audit_logs_action_id ON public.audit_logs(action, id DESC);
CREATE INDEX IF NOT EXISTS ix_audit_logs_action_target
    ON public.audit_logs(action, target_type, target_id, id DESC);
CREATE INDEX IF NOT EXISTS ix_verification_sends_subject_sent
    ON public.verification_sends(subject_key, sent_at DESC);
CREATE INDEX IF NOT EXISTS ix_verification_sends_ip_sent
    ON public.verification_sends(ip_key, sent_at DESC);
CREATE INDEX IF NOT EXISTS ix_verification_challenges_expires_at
    ON public.verification_challenges(expires_at);
CREATE INDEX IF NOT EXISTS ix_personal_password_attempts_created_at
    ON public.personal_password_attempts(created_at);
CREATE INDEX IF NOT EXISTS ix_event_batch_requests_created_at
    ON public.event_batch_requests(created_at);
CREATE INDEX IF NOT EXISTS ix_sms_outbox_status_updated
    ON public.sms_outbox(status, updated_at) WHERE status IN ('sent', 'failed');
CREATE INDEX IF NOT EXISTS ix_revoked_user_tokens_expires_at
    ON public.revoked_user_tokens(expires_at);

DROP INDEX IF EXISTS public.ix_events_start_at;
DROP INDEX IF EXISTS public.ix_events_user_id;
DROP INDEX IF EXISTS public.ix_todos_due_at;
DROP INDEX IF EXISTS public.ix_todos_user_id;
DROP INDEX IF EXISTS public.ix_verification_sends_subject_key;
DROP INDEX IF EXISTS public.ix_verification_sends_ip_key;
DROP INDEX IF EXISTS public.ix_audit_logs_action;

-- Ciphertext is randomized, so the old unique ciphertext indexes did not
-- enforce phone/email uniqueness; the blind indexes do.
DROP INDEX IF EXISTS public.ix_users_phone;
DROP INDEX IF EXISTS public.ix_email_bindings_email;
DROP INDEX IF EXISTS public.ix_users_phone_index;
DROP INDEX IF EXISTS public.ix_email_bindings_email_index;
CREATE UNIQUE INDEX ix_users_phone_index ON public.users(phone_index);
CREATE UNIQUE INDEX ix_email_bindings_email_index ON public.email_bindings(email_index);

-- Attachment owner consistency at the database boundary.
ALTER TABLE public.events ADD CONSTRAINT events_user_id_id_key UNIQUE (user_id, id);
ALTER TABLE public.todos ADD CONSTRAINT todos_user_id_id_key UNIQUE (user_id, id);
ALTER TABLE public.attachments DROP CONSTRAINT IF EXISTS attachments_event_id_fkey;
ALTER TABLE public.attachments DROP CONSTRAINT IF EXISTS attachments_todo_id_fkey;
ALTER TABLE public.attachments ADD CONSTRAINT attachments_event_owner_fkey
    FOREIGN KEY (user_id, event_id) REFERENCES public.events(user_id, id) ON DELETE CASCADE;
ALTER TABLE public.attachments ADD CONSTRAINT attachments_todo_owner_fkey
    FOREIGN KEY (user_id, todo_id) REFERENCES public.todos(user_id, id) ON DELETE CASCADE;

-- Stricter format checks for versioned AES-GCM envelopes.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_phone_encrypted_check;
ALTER TABLE public.users ADD CONSTRAINT users_phone_encrypted_check
    CHECK (phone ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$' AND phone_index ~ '^[0-9a-f]{64}$');
ALTER TABLE public.email_bindings DROP CONSTRAINT IF EXISTS email_bindings_encrypted_check;
ALTER TABLE public.email_bindings ADD CONSTRAINT email_bindings_encrypted_check
    CHECK (email ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$' AND email_index ~ '^[0-9a-f]{64}$');
ALTER TABLE public.sms_outbox DROP CONSTRAINT IF EXISTS sms_outbox_phone_encrypted_check;
ALTER TABLE public.sms_outbox ADD CONSTRAINT sms_outbox_phone_encrypted_check
    CHECK (phone_protected AND phone ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$');
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_encrypted_check;
ALTER TABLE public.events ADD CONSTRAINT events_encrypted_check
    CHECK (protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$'
        AND title = '' AND notes IS NULL AND place_name IS NULL AND address IS NULL
        AND latitude IS NULL AND longitude IS NULL);
ALTER TABLE public.todos DROP CONSTRAINT IF EXISTS todos_encrypted_check;
ALTER TABLE public.todos ADD CONSTRAINT todos_encrypted_check
    CHECK (protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$'
        AND title = '' AND place_name IS NULL AND latitude IS NULL AND longitude IS NULL);
ALTER TABLE public.event_batch_requests DROP CONSTRAINT IF EXISTS event_batch_hash_encrypted_check;
ALTER TABLE public.event_batch_requests ADD CONSTRAINT event_batch_hash_encrypted_check
    CHECK (payload_hash ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$');


-- User-owned rows cascade from users; object keys are still queued by the application first.
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_user_id_fkey;
ALTER TABLE public.events ADD CONSTRAINT events_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE public.todos DROP CONSTRAINT IF EXISTS todos_user_id_fkey;
ALTER TABLE public.todos ADD CONSTRAINT todos_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE public.email_bindings DROP CONSTRAINT IF EXISTS email_bindings_user_id_fkey;
ALTER TABLE public.email_bindings ADD CONSTRAINT email_bindings_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE public.real_name_verifications DROP CONSTRAINT IF EXISTS real_name_verifications_user_id_fkey;
ALTER TABLE public.real_name_verifications ADD CONSTRAINT real_name_verifications_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


CREATE INDEX IF NOT EXISTS ix_avatar_object_cleanups_due ON public.avatar_object_cleanups(next_attempt_at, id);
DROP INDEX IF EXISTS public.ix_avatar_object_cleanups_next_attempt_at;
CREATE INDEX IF NOT EXISTS ix_attachment_object_cleanups_due ON public.attachment_object_cleanups(next_attempt_at, id);
DROP INDEX IF EXISTS public.attachment_object_cleanups_due;

ALTER TABLE public.audit_logs ALTER COLUMN detail TYPE jsonb USING detail::jsonb;


ALTER TABLE public.real_name_verifications
    DROP CONSTRAINT IF EXISTS real_name_encrypted_format_check;
ALTER TABLE public.real_name_verifications
    ADD CONSTRAINT real_name_encrypted_format_check CHECK (
        (encrypted_name IS NULL OR encrypted_name ~ '^[A-Za-z0-9_-]+={0,2}$')
        AND (encrypted_id_number IS NULL OR encrypted_id_number ~ '^[A-Za-z0-9_-]+={0,2}$')
        AND (id_fingerprint IS NULL OR id_fingerprint ~ '^[0-9a-f]{64}$')
    );

COMMENT ON TABLE public.schema_migrations IS '已应用的数据库迁移版本台账；按版本记录，不按文件名重放历史组织迁移。';
COMMENT ON TABLE public.user_token_versions IS '用户令牌版本计数器；每次停用、换绑手机号或改密后递增，旧令牌据此失效。';
COMMENT ON TABLE public.admin_token_versions IS '管理员令牌版本计数器；停用管理员后递增。';
COMMENT ON TABLE public.revoked_user_tokens IS '已撤销的 JWT 哈希及到期时间；不保存账户版本计数器。';
COMMIT;
