BEGIN;
CREATE TABLE IF NOT EXISTS public.event_batch_requests (
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    request_id varchar(100) NOT NULL,
    payload_hash varchar(64) NOT NULL,
    event_ids text NOT NULL,
    PRIMARY KEY (user_id, request_id)
);
COMMIT;
