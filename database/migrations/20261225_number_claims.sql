-- Apply while application writers are stopped, after 20261224_architecture_hardening.
BEGIN;
LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE;
CREATE TABLE public.chronoflow_number_claims (
    number_key character varying(20) COLLATE "C" PRIMARY KEY,
    reserved_until timestamp with time zone,
    CONSTRAINT chronoflow_number_claims_format CHECK (number_key ~ '^[A-Za-z0-9_]{6,20}$')
);
INSERT INTO public.chronoflow_number_claims(number_key)
SELECT chronoflow_number FROM public.users;
DROP INDEX public.ix_users_chronoflow_number;
CREATE UNIQUE INDEX ix_users_chronoflow_number ON public.users (chronoflow_number COLLATE "C");
INSERT INTO public.schema_migrations(version) VALUES ('20261225_number_claims');
COMMIT;
