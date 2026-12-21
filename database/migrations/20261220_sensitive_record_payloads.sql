-- Apply while all old and new application writers are stopped. This only adds
-- storage; run the Java data migration before starting the updated application.
-- Existing plaintext is deliberately retained until that migration succeeds.
BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS protected_payload text;
ALTER TABLE public.todos ADD COLUMN IF NOT EXISTS protected_payload text;
ALTER TABLE public.event_batch_requests ALTER COLUMN payload_hash TYPE text;
COMMIT;
