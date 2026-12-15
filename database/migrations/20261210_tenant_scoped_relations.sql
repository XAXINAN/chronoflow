-- Tenant-scoped relations for the legacy membership/join tables (review item 24).
--
-- Problem: organization_memberships and join_requests referenced tenants,
-- organizations and persons through independent single-column foreign keys, so a
-- row could combine an organization/person from another tenant. The department
-- tables added in 20261209 use composite (tenant_id, id) foreign keys instead.
--
-- Prerequisite: database/migrations/20261209_department_accounts.sql must have
-- been applied; it creates the UNIQUE (tenant_id, id) keys this migration
-- references.
--
-- Apply exactly like the other migrations, after a backup, on a reviewed copy:
--   psql -X -v ON_ERROR_STOP=1 --single-transaction \
--     -f database/migrations/20261210_tenant_scoped_relations.sql
--
-- The pre-flight check runs before any DDL and aborts with the offending row
-- counts. It never deletes or rewrites rows: cross-tenant data must be reviewed
-- by an operator first. Every DDL statement below is guarded by a catalog check,
-- so re-running the migration is harmless.
--
-- Rollback (documented; safe to run when the application no longer depends on
-- the composite constraints):
--   ALTER TABLE public.organization_memberships
--     DROP CONSTRAINT IF EXISTS organization_memberships_tenant_organization_fk;
--   ALTER TABLE public.organization_memberships
--     DROP CONSTRAINT IF EXISTS organization_memberships_tenant_person_fk;
--   ALTER TABLE public.join_requests
--     DROP CONSTRAINT IF EXISTS join_requests_tenant_person_fk;
--   ALTER TABLE public.join_requests
--     DROP CONSTRAINT IF EXISTS join_requests_tenant_reviewer_person_fk;
-- The UNIQUE (tenant_id, id) keys on organizations/tenant_persons are created by
-- 20261209 and must stay: the department tables depend on them.

DO $$
DECLARE
    bad_membership_org bigint;
    bad_membership_person bigint;
    bad_request_person bigint;
    bad_request_reviewer bigint;
BEGIN
    IF to_regclass('public.organizations') IS NULL
       OR to_regclass('public.tenant_persons') IS NULL
       OR to_regclass('public.organization_memberships') IS NULL
       OR to_regclass('public.join_requests') IS NULL THEN
        RAISE EXCEPTION 'required table missing: apply the base schema and 20261209_department_accounts.sql first';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'organizations_tenant_id_id_unique'
           AND conrelid = 'public.organizations'::regclass
    ) OR NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'tenant_persons_tenant_id_id_unique'
           AND conrelid = 'public.tenant_persons'::regclass
    ) THEN
        RAISE EXCEPTION 'UNIQUE (tenant_id, id) keys are missing: apply 20261209_department_accounts.sql first';
    END IF;

    SELECT count(*) INTO bad_membership_org
      FROM public.organization_memberships m
      LEFT JOIN public.organizations o ON o.id = m.organization_id
     WHERE o.id IS NULL OR o.tenant_id <> m.tenant_id;

    SELECT count(*) INTO bad_membership_person
      FROM public.organization_memberships m
      LEFT JOIN public.tenant_persons p ON p.id = m.person_id
     WHERE p.id IS NULL OR p.tenant_id <> m.tenant_id;

    SELECT count(*) INTO bad_request_person
      FROM public.join_requests r
      LEFT JOIN public.tenant_persons p ON p.id = r.person_id
     WHERE p.id IS NULL OR p.tenant_id <> r.tenant_id;

    SELECT count(*) INTO bad_request_reviewer
      FROM public.join_requests r
      LEFT JOIN public.tenant_persons p ON p.id = r.reviewed_by_person_id
     WHERE r.reviewed_by_person_id IS NOT NULL
       AND (p.id IS NULL OR p.tenant_id <> r.tenant_id);

    IF bad_membership_org + bad_membership_person + bad_request_person + bad_request_reviewer > 0 THEN
        RAISE EXCEPTION
            'cross-tenant or dangling relations found: organization_memberships(organization)=%, organization_memberships(person)=%, join_requests(person)=%, join_requests(reviewed_by_person)=%',
            bad_membership_org, bad_membership_person, bad_request_person, bad_request_reviewer
            USING HINT = 'Review and correct these rows (or delete them with evidence) before re-running the migration; no data was changed.';
    END IF;
END $$;

-- Membership relation must stay inside one tenant.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'organization_memberships_tenant_organization_fk'
           AND conrelid = 'public.organization_memberships'::regclass
    ) THEN
        ALTER TABLE public.organization_memberships
            ADD CONSTRAINT organization_memberships_tenant_organization_fk
            FOREIGN KEY (tenant_id, organization_id)
            REFERENCES public.organizations (tenant_id, id) ON DELETE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'organization_memberships_tenant_person_fk'
           AND conrelid = 'public.organization_memberships'::regclass
    ) THEN
        ALTER TABLE public.organization_memberships
            ADD CONSTRAINT organization_memberships_tenant_person_fk
            FOREIGN KEY (tenant_id, person_id)
            REFERENCES public.tenant_persons (tenant_id, id) ON DELETE CASCADE;
    END IF;
END $$;

-- Join requests: applicant and reviewer must belong to the request tenant.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'join_requests_tenant_person_fk'
           AND conrelid = 'public.join_requests'::regclass
    ) THEN
        ALTER TABLE public.join_requests
            ADD CONSTRAINT join_requests_tenant_person_fk
            FOREIGN KEY (tenant_id, person_id)
            REFERENCES public.tenant_persons (tenant_id, id) ON DELETE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'join_requests_tenant_reviewer_person_fk'
           AND conrelid = 'public.join_requests'::regclass
    ) THEN
        -- Column-scoped SET NULL keeps tenant_id NOT NULL intact when the
        -- reviewing person is deleted (PostgreSQL 15+).
        ALTER TABLE public.join_requests
            ADD CONSTRAINT join_requests_tenant_reviewer_person_fk
            FOREIGN KEY (tenant_id, reviewed_by_person_id)
            REFERENCES public.tenant_persons (tenant_id, id)
            ON DELETE SET NULL (reviewed_by_person_id);
    END IF;
END $$;
