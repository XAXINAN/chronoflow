-- Repeatable upgrade for databases created before events supported an optional end time.
-- Existing events keep their start_at value and receive a NULL end_at.
BEGIN;

ALTER TABLE public.events
    ADD COLUMN IF NOT EXISTS end_at timestamp with time zone;

ALTER TABLE public.events
    ALTER COLUMN start_at DROP NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'public.events'::regclass
           AND conname = 'events_time_present_check'
    ) THEN
        ALTER TABLE public.events
            ADD CONSTRAINT events_time_present_check
            CHECK (start_at IS NOT NULL OR end_at IS NOT NULL);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'public.events'::regclass
           AND conname = 'events_time_order_check'
    ) THEN
        ALTER TABLE public.events
            ADD CONSTRAINT events_time_order_check
            CHECK (start_at IS NULL OR end_at IS NULL OR end_at >= start_at);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS ix_events_user_anchor
    ON public.events(user_id, (COALESCE(start_at, end_at)), id);

COMMIT;
