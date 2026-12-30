-- Read-only checks for the upgraded schema. Run as a trusted operator; this
-- cannot establish disk/backup encryption or authenticate ciphertext content.
\set ON_ERROR_STOP on
BEGIN TRANSACTION READ ONLY;

SELECT 'users_without_encrypted_phone' AS check_name, count(*) AS violations
FROM public.users WHERE phone_index IS NULL OR phone NOT LIKE 'cf1.%'
UNION ALL
SELECT 'users_without_phone_search_tokens', count(*) FROM public.users u
WHERE NOT EXISTS (SELECT 1 FROM public.user_phone_fragments f WHERE f.user_id=u.id)
UNION ALL
SELECT 'email_without_encryption', count(*) FROM public.email_bindings WHERE email_index IS NULL OR email NOT LIKE 'cf1.%'
UNION ALL
SELECT 'outbox_without_encryption', count(*) FROM public.sms_outbox WHERE NOT phone_protected OR phone NOT LIKE 'cf1.%'
UNION ALL
SELECT 'outbox_with_detailed_errors', count(*) FROM public.sms_outbox WHERE last_error IS NOT NULL AND last_error !~ '^[A-Za-z][A-Za-z0-9_.$]*$'
UNION ALL
SELECT 'event_without_encryption', count(*) FROM public.events
WHERE protected_payload IS NULL OR protected_payload NOT LIKE 'cf1.%' OR title<>'' OR notes IS NOT NULL
   OR place_name IS NOT NULL OR address IS NOT NULL OR latitude IS NOT NULL OR longitude IS NOT NULL
UNION ALL
SELECT 'todo_without_encryption', count(*) FROM public.todos
WHERE protected_payload IS NULL OR protected_payload NOT LIKE 'cf1.%' OR title<>'' OR place_name IS NOT NULL
   OR latitude IS NOT NULL OR longitude IS NOT NULL
UNION ALL
SELECT 'batch_hash_without_encryption', count(*) FROM public.event_batch_requests WHERE payload_hash NOT LIKE 'cf1.%'
UNION ALL
SELECT 'groups_without_encryption', count(*) FROM public.groups
WHERE protected_payload IS NULL OR protected_payload NOT LIKE 'cf1.%' OR name<>''
UNION ALL
SELECT 'group_announcements_without_encryption', count(*) FROM public.group_announcements
WHERE protected_payload IS NULL OR protected_payload NOT LIKE 'cf1.%'
UNION ALL
SELECT 'group_events_without_encryption', count(*) FROM public.group_events
WHERE protected_payload IS NULL OR protected_payload NOT LIKE 'cf1.%' OR title<>''
UNION ALL
SELECT 'group_todos_without_encryption', count(*) FROM public.group_todos
WHERE protected_payload IS NULL OR protected_payload NOT LIKE 'cf1.%' OR title<>''
UNION ALL
SELECT 'group_todo_member_states_without_encryption', count(*) FROM public.group_todo_member_states
WHERE (feedback_payload IS NOT NULL AND feedback_payload NOT LIKE 'cf1.%')
   OR (return_reason_payload IS NOT NULL AND return_reason_payload NOT LIKE 'cf1.%')
UNION ALL
SELECT 'group_notifications_without_encryption', count(*) FROM public.group_notifications
WHERE protected_payload IS NULL OR protected_payload NOT LIKE 'cf1.%'
UNION ALL
SELECT 'group_event_exceptions_without_encryption', count(*) FROM public.group_event_exceptions
WHERE protected_payload IS NOT NULL AND protected_payload NOT LIKE 'cf1.%'
UNION ALL
SELECT 'users_without_number', count(*) FROM public.users WHERE chronoflow_number IS NULL;

-- These checks establish that the expected named protections exist and are
-- validated, not that their definitions have not been altered. Compare the
-- definitions in database/schema.sql when auditing a deployment.
SELECT 'missing_or_unvalidated_encryption_checks' AS check_name, count(*) AS violations
FROM (VALUES
  ('users', 'users_phone_encrypted_check'),
  ('email_bindings', 'email_bindings_encrypted_check'),
  ('sms_outbox', 'sms_outbox_phone_encrypted_check'),
  ('events', 'events_encrypted_check'),
  ('todos', 'todos_encrypted_check'),
  ('event_batch_requests', 'event_batch_hash_encrypted_check'),
  ('groups', 'groups_encrypted_check'),
  ('group_announcements', 'group_announcements_encrypted_check'),
  ('group_events', 'group_events_encrypted_check'),
  ('group_todos', 'group_todos_encrypted_check'),
  ('group_todo_member_states', 'group_todo_member_states_feedback_check'),
  ('group_todo_member_states', 'group_todo_member_states_return_check'),
  ('group_notifications', 'group_notifications_encrypted_check'),
  ('group_event_exceptions', 'group_event_exceptions_encrypted_check')
) AS expected(table_name, constraint_name)
WHERE NOT EXISTS (
  SELECT 1 FROM pg_catalog.pg_constraint c
  JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public' AND t.relname = expected.table_name
    AND c.conname = expected.constraint_name AND c.contype = 'c' AND c.convalidated
);

SELECT 'missing_encryption_not_null' AS check_name, count(*) AS violations
FROM (VALUES
  ('users', 'phone_index'), ('email_bindings', 'email_index'),
  ('events', 'protected_payload'), ('todos', 'protected_payload'),
  ('groups', 'protected_payload'), ('group_announcements', 'protected_payload'),
  ('group_events', 'protected_payload'), ('group_todos', 'protected_payload'),
  ('group_notifications', 'protected_payload')
) AS expected(table_name, column_name)
WHERE NOT EXISTS (
  SELECT 1 FROM pg_catalog.pg_attribute a
  JOIN pg_catalog.pg_class t ON t.oid = a.attrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public' AND t.relname = expected.table_name
    AND a.attname = expected.column_name AND a.attnotnull AND NOT a.attisdropped
);

-- Reports only the transport for this connection, not other clients or the
-- encryption of the underlying disk, backup, snapshot, or object storage.
SELECT current_database() AS database_name, ssl, version AS tls_version
FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid();
COMMIT;
