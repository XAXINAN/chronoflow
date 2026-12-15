-- ---------------------------------------------------------------------------
-- 到期清理函数：审计表对运行角色保持只增不改/不可直接删除；只有这两个
-- SECURITY DEFINER 函数可以按保留期下限批量删除到期记录，并向运行角色授予
-- EXECUTE。函数会拒绝比 24/12 个月更短的保留期，防止误配置或调用方越权。
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_department_audits_batch(p_cutoff timestamptz, p_batch integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_batch integer := LEAST(GREATEST(COALESCE(p_batch, 1), 1), 10000);
    v_deleted integer;
BEGIN
    IF p_cutoff IS NULL THEN
        RAISE EXCEPTION 'cutoff is required';
    END IF;
    IF p_cutoff > now() - interval '24 months' THEN
        RAISE EXCEPTION 'department audit retention cannot be shorter than 24 months';
    END IF;
    WITH expired AS (
        SELECT id FROM public.department_audits
        WHERE created_at < p_cutoff
        ORDER BY id
        LIMIT v_batch
    )
    DELETE FROM public.department_audits AS target
    USING expired
    WHERE target.id = expired.id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.purge_department_audits_batch(timestamptz, integer) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.purge_platform_audits_batch(p_cutoff timestamptz, p_batch integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_batch integer := LEAST(GREATEST(COALESCE(p_batch, 1), 1), 10000);
    v_deleted integer;
BEGIN
    IF p_cutoff IS NULL THEN
        RAISE EXCEPTION 'cutoff is required';
    END IF;
    IF p_cutoff > now() - interval '12 months' THEN
        RAISE EXCEPTION 'platform audit retention cannot be shorter than 12 months';
    END IF;
    WITH expired AS (
        SELECT id FROM public.audit_logs
        WHERE created_at < p_cutoff
        ORDER BY id
        LIMIT v_batch
    )
    DELETE FROM public.audit_logs AS target
    USING expired
    WHERE target.id = expired.id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.purge_platform_audits_batch(timestamptz, integer) FROM PUBLIC;
