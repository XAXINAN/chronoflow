-- Repair group tables that are missing from databases created before the latest
-- group content migration. Safe to run repeatedly.
\set ON_ERROR_STOP on
BEGIN;

CREATE TABLE IF NOT EXISTS public.group_event_nudges (
    group_event_id bigint NOT NULL REFERENCES public.group_events(id) ON DELETE CASCADE,
    occurrence_date date NOT NULL,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    reminded_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (group_event_id, occurrence_date, user_id)
);

ALTER TABLE public.group_todo_member_states
    ADD COLUMN IF NOT EXISTS read_reminded_at timestamp with time zone;
ALTER TABLE public.group_todo_member_states
    ADD COLUMN IF NOT EXISTS completed_reminded_at timestamp with time zone;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chronoflow_app') THEN
        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.group_event_nudges TO chronoflow_app';
    END IF;
END $$;

COMMIT;
