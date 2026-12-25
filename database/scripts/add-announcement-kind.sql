-- One-time, repeatable update for databases created before announcement kinds existed.
-- Run as the database owner before deploying the server that reads/writes app_announcements.kind.
BEGIN;

ALTER TABLE public.app_announcements
    ADD COLUMN IF NOT EXISTS kind character varying(32) NOT NULL DEFAULT 'notice';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint
         WHERE conrelid = 'public.app_announcements'::regclass
           AND conname = 'app_announcements_kind_check'
    ) THEN
        ALTER TABLE public.app_announcements
            ADD CONSTRAINT app_announcements_kind_check
            CHECK (kind IN ('notice', 'software_update'));
    END IF;
END $$;

COMMIT;
