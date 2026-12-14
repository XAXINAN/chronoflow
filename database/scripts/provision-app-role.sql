-- Least-privilege runtime role for the Java business service (review item 54).
--
-- The PostgreSQL bootstrap superuser (POSTGRES_USER / the role that ran
-- schema.sql) keeps owning the schema and stays reserved for db-init and
-- migrations. The Java process must connect as chronoflow_app, which has no DDL,
-- no TRUNCATE, no role attributes, no object ownership and an append-only or
-- delete-only view of audit/AI tables.
--
-- Run as the database owner/superuser, exactly like db-init:
--   psql -X -v ON_ERROR_STOP=1 -v 'app_password=...' -f provision-app-role.sql
-- or export APP_DB_PASSWORD and omit -v. An empty password is rejected.
--
-- The script is re-runnable on existing databases: it re-asserts the same
-- grants, resets the password and never removes the bootstrap owner. Run it
-- again after adding new business tables so the new tables get runtime grants.
-- Rollback (revoke access):
--   DROP OWNED BY chronoflow_app;   -- or REVOKE ALL ... ; ALTER ROLE chronoflow_app NOLOGIN;
--   then restart the Java service with the previous datasource credentials.
--
-- Verification of the resulting privileges (run as an operator):
--   SELECT current_user;                         -- chronoflow_app over the app connection
--   CREATE TABLE public.should_fail (id int);    -- must fail: permission denied
--   INSERT INTO public.audit_logs ...;           -- must work
--   UPDATE public.audit_logs SET action = '';    -- must fail: append-only
--   SELECT * FROM public.chat_messages LIMIT 1;  -- must fail for the app role
\set ON_ERROR_STOP on
\if :{?app_password}
\else
\getenv app_password APP_DB_PASSWORD
\endif
BEGIN;

-- Fail before changing the role if the password is empty.
SELECT 1 / CASE WHEN length(:'app_password') > 0 THEN 1 ELSE 0 END;

SELECT format('CREATE ROLE chronoflow_app LOGIN PASSWORD %L', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chronoflow_app')
\gexec

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chronoflow_app'
               AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
       OR EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member
                  WHERE r.rolname = 'chronoflow_app') THEN
        RAISE EXCEPTION 'chronoflow_app has elevated attributes or role memberships; review them before provisioning';
    END IF;
END $$;

ALTER ROLE chronoflow_app LOGIN PASSWORD :'app_password';
DO $$ BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO chronoflow_app', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO chronoflow_app;

-- Business tables: full DML, derived from the catalog so a newly added table is
-- covered on the next provisioning run instead of surfacing as a runtime 500.
-- Audit tables are append-only and AI tables only support the account-deletion
-- cleanup; those are granted explicitly below.
DO $$
DECLARE
    tbl record;
    limited_table text;
    limited text[] := ARRAY[
        'audit_logs', 'department_audits', 'admin_audits',
        'chat_conversations', 'chat_messages', 'agent_tool_call_audits'
    ];
BEGIN
    FOREACH limited_table IN ARRAY limited LOOP
        IF to_regclass(format('public.%I', limited_table)) IS NULL THEN
            RAISE EXCEPTION 'expected table public.% is missing; apply the base schema first', limited_table;
        END IF;
    END LOOP;
    FOR tbl IN SELECT c.relname FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
                 AND c.relname <> ALL (limited) LOOP
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO chronoflow_app', tbl.relname);
    END LOOP;
END $$;

-- Audit records must not be rewritten or erased by the runtime role.
GRANT SELECT, INSERT ON TABLE public.audit_logs, public.department_audits, public.admin_audits TO chronoflow_app;

-- 到期清理通过 SECURITY DEFINER 函数执行：运行角色不能直接更新/删除审计表，
-- 函数自身拒绝短于政策下限的 cutoff。
REVOKE ALL ON FUNCTION public.purge_department_audits_batch(timestamptz, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_platform_audits_batch(timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_department_audits_batch(timestamptz, integer) TO chronoflow_app;
GRANT EXECUTE ON FUNCTION public.purge_platform_audits_batch(timestamptz, integer) TO chronoflow_app;

-- AI conversation data belongs to the Python service. The Java account-deletion
-- path still needs to delete a user's conversations. PostgreSQL also requires
-- SELECT on the columns read by WHERE for a DELETE, so grant column-level reads
-- only: no message content or tool payload becomes readable.
GRANT SELECT ON TABLE public.chat_conversations TO chronoflow_app;
GRANT SELECT (conversation_id) ON TABLE public.chat_messages TO chronoflow_app;
GRANT SELECT (user_id) ON TABLE public.agent_tool_call_audits TO chronoflow_app;
GRANT DELETE ON TABLE public.chat_conversations, public.chat_messages, public.agent_tool_call_audits TO chronoflow_app;

-- Sequence usage for tables the runtime role inserts into (INSERT would fail
-- otherwise). AI sequences stay ungranted because those tables are delete-only.
DO $$
DECLARE
    sequence_name text;
BEGIN
    FOR sequence_name IN
        SELECT DISTINCT seq.relname
          FROM pg_depend d
          JOIN pg_class seq ON seq.oid = d.objid AND seq.relkind = 'S'
          JOIN pg_class tbl ON tbl.oid = d.refobjid
          JOIN pg_namespace n ON n.oid = tbl.relnamespace
         WHERE d.deptype IN ('a', 'i')
           AND n.nspname = 'public'
           AND tbl.relname NOT IN ('chat_conversations', 'chat_messages', 'agent_tool_call_audits')
    LOOP
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.%I TO chronoflow_app', sequence_name);
    END LOOP;
END $$;

-- Reject pre-existing (direct or PUBLIC) privileges that would give the runtime
-- role more than intended. Grants are additive, so this is the only place that
-- can catch an operator or another script widening the role.
DO $$
DECLARE
    obj record;
    col record;
    privilege_name text;
    limited text[] := ARRAY[
        'audit_logs', 'department_audits', 'admin_audits',
        'chat_conversations', 'chat_messages', 'agent_tool_call_audits'
    ];
BEGIN
    IF has_schema_privilege('chronoflow_app', 'public', 'CREATE') THEN
        RAISE EXCEPTION 'chronoflow_app can create objects in the public schema';
    END IF;

    FOR obj IN SELECT c.oid, c.relname, c.relkind, c.relowner FROM pg_class c
               JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S') LOOP
        IF obj.relowner = (SELECT oid FROM pg_roles WHERE rolname = 'chronoflow_app') THEN
            RAISE EXCEPTION 'chronoflow_app owns public object %', obj.relname;
        END IF;
        IF obj.relkind = 'S' THEN
            IF obj.oid NOT IN (
                SELECT d.objid
                  FROM pg_depend d
                  JOIN pg_class tbl ON tbl.oid = d.refobjid
                  JOIN pg_namespace n ON n.oid = tbl.relnamespace
                 WHERE d.deptype IN ('a', 'i') AND n.nspname = 'public'
                   AND tbl.relname NOT IN ('chat_conversations', 'chat_messages', 'agent_tool_call_audits')
            ) AND (has_sequence_privilege('chronoflow_app', obj.oid, 'USAGE')
                   OR has_sequence_privilege('chronoflow_app', obj.oid, 'SELECT')
                   OR has_sequence_privilege('chronoflow_app', obj.oid, 'UPDATE')) THEN
                RAISE EXCEPTION 'chronoflow_app has unexpected privilege on sequence %', obj.relname;
            END IF;
            IF has_sequence_privilege('chronoflow_app', obj.oid, 'UPDATE') THEN
                RAISE EXCEPTION 'chronoflow_app has unexpected UPDATE privilege on sequence %', obj.relname;
            END IF;
        ELSIF obj.relname IN ('audit_logs', 'department_audits', 'admin_audits') THEN
            FOREACH privilege_name IN ARRAY ARRAY['UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
                IF has_table_privilege('chronoflow_app', obj.oid, privilege_name) THEN
                    RAISE EXCEPTION 'chronoflow_app has unexpected % privilege on append-only %', privilege_name, obj.relname;
                END IF;
            END LOOP;
        ELSIF obj.relname = 'chat_conversations' THEN
            FOREACH privilege_name IN ARRAY ARRAY['INSERT', 'UPDATE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
                IF has_table_privilege('chronoflow_app', obj.oid, privilege_name) THEN
                    RAISE EXCEPTION 'chronoflow_app has unexpected % privilege on %', privilege_name, obj.relname;
                END IF;
            END LOOP;
        ELSIF obj.relname IN ('chat_messages', 'agent_tool_call_audits') THEN
            FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
                IF has_table_privilege('chronoflow_app', obj.oid, privilege_name) THEN
                    RAISE EXCEPTION 'chronoflow_app has unexpected % privilege on %', privilege_name, obj.relname;
                END IF;
            END LOOP;
            FOR col IN SELECT attnum, attname FROM pg_attribute
                        WHERE attrelid = obj.oid AND attnum > 0 AND NOT attisdropped LOOP
                FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'] LOOP
                    IF has_column_privilege('chronoflow_app', obj.oid, col.attnum, privilege_name)
                       AND NOT (privilege_name = 'SELECT' AND col.attname = CASE obj.relname
                                    WHEN 'chat_messages' THEN 'conversation_id'
                                    ELSE 'user_id' END) THEN
                        RAISE EXCEPTION 'chronoflow_app has unexpected % privilege on %.%', privilege_name, obj.relname, col.attname;
                    END IF;
                END LOOP;
            END LOOP;
        ELSE
            FOREACH privilege_name IN ARRAY ARRAY['TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
                IF has_table_privilege('chronoflow_app', obj.oid, privilege_name) THEN
                    RAISE EXCEPTION 'chronoflow_app has unexpected % privilege on %', privilege_name, obj.relname;
                END IF;
            END LOOP;
        END IF;
    END LOOP;
END $$;
COMMIT;
