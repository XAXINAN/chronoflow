-- Stop application writers while assigning numbers to existing users.
BEGIN;
LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS chronoflow_number varchar(20);
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS chronoflow_number_changed_at timestamptz;

-- Reserve a unique 8-digit number for each existing account without exposing
-- the database id. New accounts are assigned a random unused number in Java.
DO $$
DECLARE missing_count bigint;
BEGIN
    SELECT count(*) INTO missing_count FROM public.users WHERE chronoflow_number IS NULL;
    IF missing_count > 90000000 THEN
        RAISE EXCEPTION 'too many accounts for the 8-digit migration range';
    END IF;
    IF missing_count > 0 AND EXISTS (SELECT 1 FROM public.users WHERE chronoflow_number IS NOT NULL) THEN
        RAISE EXCEPTION 'partially assigned numbers require an explicit migration review';
    END IF;
END $$;
WITH assigned AS (
    SELECT id, (9999999 + row_number() OVER (ORDER BY random(), id))::text AS number
    FROM public.users WHERE chronoflow_number IS NULL
)
UPDATE public.users AS u SET chronoflow_number=assigned.number FROM assigned WHERE u.id=assigned.id;
ALTER TABLE public.users ALTER COLUMN chronoflow_number SET NOT NULL;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_chronoflow_number_check;
ALTER TABLE public.users ADD CONSTRAINT users_chronoflow_number_check CHECK (chronoflow_number ~ '^[A-Za-z0-9_]{6,20}$');
DROP INDEX IF EXISTS public.ix_users_chronoflow_number;
CREATE UNIQUE INDEX ix_users_chronoflow_number ON public.users (lower(chronoflow_number COLLATE "C"));
COMMIT;
