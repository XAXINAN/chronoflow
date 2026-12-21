-- Stop all old writers before migration. This adds storage only; contact data
-- must be encrypted and indexes filled by the application data migration.
BEGIN;
ALTER TABLE public.users ALTER COLUMN phone TYPE text;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone_index varchar(64);
CREATE UNIQUE INDEX IF NOT EXISTS ix_users_phone_index ON public.users(phone_index) WHERE phone_index IS NOT NULL;
ALTER TABLE public.email_bindings ALTER COLUMN email TYPE text;
ALTER TABLE public.email_bindings ADD COLUMN IF NOT EXISTS email_index varchar(64);
CREATE UNIQUE INDEX IF NOT EXISTS ix_email_bindings_email_index ON public.email_bindings(email_index) WHERE email_index IS NOT NULL;
ALTER TABLE public.sms_outbox ALTER COLUMN phone TYPE text;
ALTER TABLE public.sms_outbox ADD COLUMN IF NOT EXISTS phone_protected boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS public.user_phone_fragments (
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    fragment_index varchar(64) NOT NULL,
    PRIMARY KEY (user_id, fragment_index)
);
CREATE INDEX IF NOT EXISTS ix_user_phone_fragments_lookup ON public.user_phone_fragments(fragment_index, user_id);
COMMIT;
