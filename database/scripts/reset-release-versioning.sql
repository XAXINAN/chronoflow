-- One-time full version reset: clear old version availability, disabled state, and software-update announcements.
BEGIN;

CREATE TABLE IF NOT EXISTS public.app_release_versions (
    version_code integer PRIMARY KEY CHECK (version_code > 0),
    version character varying(32) NOT NULL,
    disabled boolean NOT NULL DEFAULT false,
    disabled_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);

DELETE FROM public.app_announcements WHERE kind = 'software_update';
DELETE FROM public.app_release_versions;
INSERT INTO public.app_release_versions(version_code, version) VALUES (1, '0.0.1');

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_release_versions TO chronoflow_app;

COMMIT;
