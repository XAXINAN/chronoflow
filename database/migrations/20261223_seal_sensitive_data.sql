-- Run only AFTER both offline Java data migrations have completed and been
-- verified. Old application versions cannot write after these constraints.
BEGIN;
LOCK TABLE public.users, public.email_bindings, public.sms_outbox, public.events, public.todos, public.event_batch_requests IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.users ALTER COLUMN phone_index SET NOT NULL;
ALTER TABLE public.email_bindings ALTER COLUMN email_index SET NOT NULL;
ALTER TABLE public.events ALTER COLUMN protected_payload SET NOT NULL;
ALTER TABLE public.todos ALTER COLUMN protected_payload SET NOT NULL;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_phone_encrypted_check;
ALTER TABLE public.email_bindings DROP CONSTRAINT IF EXISTS email_bindings_encrypted_check;
ALTER TABLE public.sms_outbox DROP CONSTRAINT IF EXISTS sms_outbox_phone_encrypted_check;
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_encrypted_check;
ALTER TABLE public.todos DROP CONSTRAINT IF EXISTS todos_encrypted_check;
ALTER TABLE public.event_batch_requests DROP CONSTRAINT IF EXISTS event_batch_hash_encrypted_check;
ALTER TABLE public.users ADD CONSTRAINT users_phone_encrypted_check CHECK (phone LIKE 'cf1.%' AND phone_index ~ '^[0-9a-f]{64}$');
ALTER TABLE public.email_bindings ADD CONSTRAINT email_bindings_encrypted_check CHECK (email LIKE 'cf1.%' AND email_index ~ '^[0-9a-f]{64}$');
ALTER TABLE public.sms_outbox ADD CONSTRAINT sms_outbox_phone_encrypted_check CHECK (phone_protected AND phone LIKE 'cf1.%');
ALTER TABLE public.events ADD CONSTRAINT events_encrypted_check CHECK (protected_payload LIKE 'cf1.%' AND title='' AND notes IS NULL AND place_name IS NULL AND address IS NULL AND latitude IS NULL AND longitude IS NULL);
ALTER TABLE public.todos ADD CONSTRAINT todos_encrypted_check CHECK (protected_payload LIKE 'cf1.%' AND title='' AND place_name IS NULL AND latitude IS NULL AND longitude IS NULL);
ALTER TABLE public.event_batch_requests ADD CONSTRAINT event_batch_hash_encrypted_check CHECK (payload_hash LIKE 'cf1.%');
COMMIT;
