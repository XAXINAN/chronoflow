-- Permanently remove retired conversation and tool audit records.
BEGIN;
DROP TABLE IF EXISTS public.agent_tool_call_audits;
DROP TABLE IF EXISTS public.chat_messages;
DROP TABLE IF EXISTS public.chat_conversations;
COMMIT;
