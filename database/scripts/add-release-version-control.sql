-- Admin-controlled release availability. Safe to run repeatedly.
BEGIN;

CREATE TABLE IF NOT EXISTS public.app_release_versions (
    version_code integer PRIMARY KEY CHECK (version_code > 0),
    version character varying(32) NOT NULL,
    disabled boolean NOT NULL DEFAULT false,
    disabled_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.app_release_versions IS '发布版本可用性；disabled=true 的版本会被强制更新公告替换，最新版本不可停用。';
COMMENT ON COLUMN public.app_release_versions.disabled IS '管理员停用标记；停用后已安装该版本的用户会收到不可关闭的软件更新公告。';

INSERT INTO public.app_release_versions(version_code, version) VALUES (1, '0.0.1')
ON CONFLICT (version_code) DO NOTHING;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_release_versions TO chronoflow_app;

COMMIT;
