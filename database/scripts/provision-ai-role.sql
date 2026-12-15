-- Keep role changes atomic and fail immediately on any privilege error.
\set ON_ERROR_STOP on
\if :{?ai_password}
\else
\getenv ai_password AI_DB_PASSWORD
\endif
BEGIN;

-- Fail before changing the role if the password is empty.
SELECT 1 / CASE WHEN length(:'ai_password') > 0 THEN 1 ELSE 0 END;

SELECT format('CREATE ROLE chronoflow_ai LOGIN PASSWORD %L', :'ai_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chronoflow_ai')
\gexec

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chronoflow_ai'
               AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
       OR EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member
                  WHERE r.rolname = 'chronoflow_ai') THEN
        RAISE EXCEPTION 'chronoflow_ai has elevated attributes or role memberships; review them before provisioning';
    END IF;
END $$;

ALTER ROLE chronoflow_ai LOGIN PASSWORD :'ai_password';
DO $$ BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO chronoflow_ai', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO chronoflow_ai;

-- Java owns the identity data. AI can read only the identity status needed to
-- validate a Java-issued token and the revocation list needed for logout.
GRANT SELECT (id, disabled) ON TABLE users TO chronoflow_ai;
GRANT SELECT (token_hash, expires_at) ON TABLE revoked_user_tokens TO chronoflow_ai;

-- Python owns only the AI conversation and tool audit records.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    chat_conversations, chat_messages, agent_tool_call_audits TO chronoflow_ai;

DO $$
DECLARE sequence_name text;
BEGIN
    FOREACH sequence_name IN ARRAY ARRAY[
        pg_get_serial_sequence('chat_conversations', 'id'),
        pg_get_serial_sequence('chat_messages', 'id'),
        pg_get_serial_sequence('agent_tool_call_audits', 'id')
    ] LOOP
        IF sequence_name IS NOT NULL THEN
            EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO chronoflow_ai', sequence_name);
        END IF;
    END LOOP;
END $$;

-- Grants are additive. Reject pre-existing direct or PUBLIC privileges that
-- would let this role access business data or mutate other tables/sequences.
-- Allowlisted AI sequences are verified as well: only USAGE and SELECT are
-- acceptable there, because UPDATE would silently rewrite generated IDs.
DO $$
DECLARE
    obj record;
    col record;
    privilege_name text;
BEGIN
    IF has_schema_privilege('chronoflow_ai', 'public', 'CREATE') THEN
        RAISE EXCEPTION 'chronoflow_ai can create objects in public schema';
    END IF;
    FOR obj IN SELECT c.oid, c.relname, c.relkind, c.relowner FROM pg_class c
               JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','f','S') LOOP
        IF obj.relowner = (SELECT oid FROM pg_roles WHERE rolname = 'chronoflow_ai') THEN
            RAISE EXCEPTION 'chronoflow_ai owns public object %', obj.relname;
        END IF;
        IF obj.relkind = 'S' THEN
            IF obj.oid IN (
                SELECT pg_get_serial_sequence(name, 'id')::regclass::oid
                FROM unnest(ARRAY['chat_conversations','chat_messages','agent_tool_call_audits']) AS name
                WHERE pg_get_serial_sequence(name, 'id') IS NOT NULL
            ) THEN
                -- 允许列表中的序列只应具备 USAGE、SELECT；任何 UPDATE 权限（直接授予或经 PUBLIC
                -- 继承）都能修改序列值，必须同样拒绝，否则会覆盖其他会话使用的 ID。
                IF has_sequence_privilege('chronoflow_ai', obj.oid, 'UPDATE') THEN
                    RAISE EXCEPTION 'chronoflow_ai has unnecessary UPDATE privilege on allowlisted sequence %', obj.relname;
                END IF;
            ELSIF (has_sequence_privilege('chronoflow_ai', obj.oid, 'USAGE')
                   OR has_sequence_privilege('chronoflow_ai', obj.oid, 'SELECT')
                   OR has_sequence_privilege('chronoflow_ai', obj.oid, 'UPDATE')) THEN
                RAISE EXCEPTION 'chronoflow_ai has unexpected privilege on sequence %', obj.relname;
            END IF;
        ELSIF obj.relname IN ('chat_conversations','chat_messages','agent_tool_call_audits') THEN
            FOREACH privilege_name IN ARRAY ARRAY['TRUNCATE','REFERENCES','TRIGGER'] LOOP
                IF has_table_privilege('chronoflow_ai', obj.oid, privilege_name) THEN
                    RAISE EXCEPTION 'chronoflow_ai has unexpected % privilege on %', privilege_name, obj.relname;
                END IF;
            END LOOP;
        ELSE
            FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
                IF has_table_privilege('chronoflow_ai', obj.oid, privilege_name) THEN
                    RAISE EXCEPTION 'chronoflow_ai has unexpected % privilege on %', privilege_name, obj.relname;
                END IF;
            END LOOP;
            FOR col IN SELECT attnum, attname FROM pg_attribute WHERE attrelid = obj.oid AND attnum > 0 AND NOT attisdropped LOOP
                FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
                    IF NOT (privilege_name = 'SELECT' AND
                        ((obj.relname = 'users' AND col.attname IN ('id','disabled')) OR
                         (obj.relname = 'revoked_user_tokens' AND col.attname IN ('token_hash','expires_at'))))
                       AND has_column_privilege('chronoflow_ai', obj.oid, col.attnum, privilege_name) THEN
                        RAISE EXCEPTION 'chronoflow_ai has unexpected % privilege on %.%', privilege_name, obj.relname, col.attname;
                    END IF;
                END LOOP;
            END LOOP;
        END IF;
    END LOOP;
END $$;
COMMIT;
