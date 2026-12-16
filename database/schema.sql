-- ChronoFlow initial PostgreSQL 17 schema. Apply only to a new, empty database.
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_accounts (
    id integer NOT NULL,
    username character varying(80) NOT NULL,
    password_hash character varying(256) NOT NULL,
    role character varying(20) NOT NULL,
    disabled boolean NOT NULL,
    tenant_id integer
);


--
-- Name: admin_accounts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.admin_accounts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: admin_accounts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.admin_accounts_id_seq OWNED BY public.admin_accounts.id;


--
-- Name: admin_audits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_audits (
    id integer NOT NULL,
    admin_id integer NOT NULL,
    method character varying(10) NOT NULL,
    path character varying(250) NOT NULL,
    status integer NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: admin_audits_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.admin_audits_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: admin_audits_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.admin_audits_id_seq OWNED BY public.admin_audits.id;


--
-- Name: agent_tool_call_audits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_tool_call_audits (
    id integer NOT NULL,
    call_id character varying(80) NOT NULL,
    user_id integer NOT NULL,
    conversation_id integer,
    tool_name character varying(160) NOT NULL,
    status character varying(24) NOT NULL,
    arguments json NOT NULL,
    result_summary text,
    error_message text,
    started_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone,
    duration_ms integer
);


--
-- Name: agent_tool_call_audits_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.agent_tool_call_audits_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: agent_tool_call_audits_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.agent_tool_call_audits_id_seq OWNED BY public.agent_tool_call_audits.id;


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id integer NOT NULL,
    actor_admin_id integer,
    actor_kind character varying(20) NOT NULL,
    tenant_id integer,
    action character varying(80) NOT NULL,
    target_type character varying(40) NOT NULL,
    target_id character varying(80),
    result character varying(16) NOT NULL,
    reason character varying(500),
    detail json,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;


--
-- Name: avatar_object_cleanups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.avatar_object_cleanups (
    id integer NOT NULL,
    object_key character varying(512) NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: avatar_object_cleanups_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.avatar_object_cleanups_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: avatar_object_cleanups_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.avatar_object_cleanups_id_seq OWNED BY public.avatar_object_cleanups.id;


--
-- Name: avatar_upload_intents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.avatar_upload_intents (
    id character varying(36) NOT NULL,
    user_id integer NOT NULL,
    object_key character varying(512) NOT NULL,
    expected_size integer NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone
);


--
-- Name: chat_conversations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_conversations (
    id integer NOT NULL,
    user_id integer NOT NULL,
    title character varying(120) NOT NULL,
    memory_summary text,
    compacted_message_count integer NOT NULL,
    context_tokens integer NOT NULL,
    last_compacted_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: chat_conversations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.chat_conversations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: chat_conversations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.chat_conversations_id_seq OWNED BY public.chat_conversations.id;


--
-- Name: chat_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_messages (
    id integer NOT NULL,
    conversation_id integer NOT NULL,
    role character varying(16) NOT NULL,
    content text NOT NULL,
    metadata json NOT NULL,
    created_at timestamp with time zone NOT NULL
);


--
-- Name: chat_messages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.chat_messages_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: chat_messages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.chat_messages_id_seq OWNED BY public.chat_messages.id;


--
-- Name: email_bindings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_bindings (
    id integer NOT NULL,
    user_id integer NOT NULL,
    email character varying(320) NOT NULL,
    verified_at timestamp with time zone NOT NULL
);


--
-- Name: email_bindings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.email_bindings_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: email_bindings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.email_bindings_id_seq OWNED BY public.email_bindings.id;


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    id integer NOT NULL,
    user_id integer NOT NULL,
    title character varying(200) NOT NULL,
    start_at timestamp with time zone NOT NULL,
    notes text,
    place_name character varying(200),
    address character varying(500),
    latitude double precision,
    longitude double precision,
    recurrence text,
    reminder_minutes integer,
    skipped_dates text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.events_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.events_id_seq OWNED BY public.events.id;


--
-- Name: join_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.join_requests (
    id integer NOT NULL,
    tenant_id integer NOT NULL,
    person_id integer NOT NULL,
    user_id integer NOT NULL,
    status character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    reviewed_by_admin_id integer,
    reviewed_by_person_id integer,
    reviewed_at timestamp with time zone,
    decision_note character varying(200),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_join_requests_status CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'withdrawn'::character varying])::text[])))
);


--
-- Name: join_requests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.join_requests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: join_requests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.join_requests_id_seq OWNED BY public.join_requests.id;


--
-- Name: memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.memberships (
    id integer NOT NULL,
    user_id integer NOT NULL,
    tenant_id integer NOT NULL,
    role character varying(20) DEFAULT 'member'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: memberships_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.memberships_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: memberships_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.memberships_id_seq OWNED BY public.memberships.id;


--
-- Name: organization_memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organization_memberships (
    id integer NOT NULL,
    tenant_id integer NOT NULL,
    organization_id integer NOT NULL,
    person_id integer NOT NULL,
    role character varying(20) DEFAULT 'member'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_organization_memberships_role CHECK (((role)::text = ANY ((ARRAY['member'::character varying, 'manager'::character varying])::text[])))
);


--
-- Name: organization_memberships_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.organization_memberships_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: organization_memberships_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.organization_memberships_id_seq OWNED BY public.organization_memberships.id;


--
-- Name: organizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organizations (
    id integer NOT NULL,
    tenant_id integer NOT NULL,
    parent_id integer,
    name character varying(80) NOT NULL,
    disabled boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: organizations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.organizations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: organizations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.organizations_id_seq OWNED BY public.organizations.id;


--
-- Name: real_name_verifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.real_name_verifications (
    id integer NOT NULL,
    user_id integer NOT NULL,
    certify_id character varying(128),
    encrypted_name text,
    encrypted_id_number text,
    id_fingerprint character varying(64),
    verified boolean NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: real_name_verifications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.real_name_verifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: real_name_verifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.real_name_verifications_id_seq OWNED BY public.real_name_verifications.id;


--
-- Name: revoked_user_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.revoked_user_tokens (
    token_hash character varying(64) NOT NULL,
    expires_at timestamp with time zone NOT NULL
);


--
-- Name: tenant_person_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenant_person_roles (
    id integer NOT NULL,
    tenant_id integer NOT NULL,
    person_id integer NOT NULL,
    role character varying(20) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_tenant_person_roles_role CHECK (((role)::text = 'tenant_admin'::text))
);


--
-- Name: tenant_person_roles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tenant_person_roles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tenant_person_roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tenant_person_roles_id_seq OWNED BY public.tenant_person_roles.id;


--
-- Name: tenant_persons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenant_persons (
    id integer NOT NULL,
    tenant_id integer NOT NULL,
    personnel_number character varying(40) NOT NULL,
    name character varying(80) NOT NULL,
    user_id integer,
    disabled boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: tenant_persons_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tenant_persons_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tenant_persons_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tenant_persons_id_seq OWNED BY public.tenant_persons.id;


--
-- Name: tenants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenants (
    id integer NOT NULL,
    name character varying(80) NOT NULL,
    slug character varying(40) NOT NULL,
    disabled boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    code character varying(20),
    is_legacy boolean DEFAULT false NOT NULL
);


--
-- Name: tenants_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tenants_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tenants_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tenants_id_seq OWNED BY public.tenants.id;


--
-- Name: todos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.todos (
    id integer NOT NULL,
    user_id integer NOT NULL,
    title character varying(300) NOT NULL,
    completed boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    due_at timestamp with time zone,
    place_name character varying(200),
    latitude double precision,
    longitude double precision
);


--
-- Name: todos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.todos_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: todos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.todos_id_seq OWNED BY public.todos.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    phone character varying(32) NOT NULL,
    disabled boolean NOT NULL,
    age_confirmed_at timestamp with time zone,
    legal_policy_version character varying(32),
    legal_policy_accepted_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    nickname character varying(40),
    nickname_updated_at timestamp with time zone,
    avatar_key character varying(512)
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: verification_challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verification_challenges (
    subject_key character varying(64) NOT NULL,
    code_hash character varying(64) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    attempts integer NOT NULL
);


--
-- Name: verification_sends; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verification_sends (
    id integer NOT NULL,
    subject_key character varying(64) NOT NULL,
    ip_key character varying(64) NOT NULL,
    sent_at timestamp with time zone NOT NULL
);


--
-- Name: verification_sends_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.verification_sends_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: verification_sends_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.verification_sends_id_seq OWNED BY public.verification_sends.id;


--
-- Name: admin_accounts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_accounts ALTER COLUMN id SET DEFAULT nextval('public.admin_accounts_id_seq'::regclass);


--
-- Name: admin_audits id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_audits ALTER COLUMN id SET DEFAULT nextval('public.admin_audits_id_seq'::regclass);


--
-- Name: agent_tool_call_audits id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_tool_call_audits ALTER COLUMN id SET DEFAULT nextval('public.agent_tool_call_audits_id_seq'::regclass);


--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Name: avatar_object_cleanups id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatar_object_cleanups ALTER COLUMN id SET DEFAULT nextval('public.avatar_object_cleanups_id_seq'::regclass);


--
-- Name: chat_conversations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_conversations ALTER COLUMN id SET DEFAULT nextval('public.chat_conversations_id_seq'::regclass);


--
-- Name: chat_messages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_messages ALTER COLUMN id SET DEFAULT nextval('public.chat_messages_id_seq'::regclass);


--
-- Name: email_bindings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_bindings ALTER COLUMN id SET DEFAULT nextval('public.email_bindings_id_seq'::regclass);


--
-- Name: events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events ALTER COLUMN id SET DEFAULT nextval('public.events_id_seq'::regclass);


--
-- Name: join_requests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests ALTER COLUMN id SET DEFAULT nextval('public.join_requests_id_seq'::regclass);


--
-- Name: memberships id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships ALTER COLUMN id SET DEFAULT nextval('public.memberships_id_seq'::regclass);


--
-- Name: organization_memberships id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_memberships ALTER COLUMN id SET DEFAULT nextval('public.organization_memberships_id_seq'::regclass);


--
-- Name: organizations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations ALTER COLUMN id SET DEFAULT nextval('public.organizations_id_seq'::regclass);


--
-- Name: real_name_verifications id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.real_name_verifications ALTER COLUMN id SET DEFAULT nextval('public.real_name_verifications_id_seq'::regclass);


--
-- Name: tenant_person_roles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_person_roles ALTER COLUMN id SET DEFAULT nextval('public.tenant_person_roles_id_seq'::regclass);


--
-- Name: tenant_persons id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_persons ALTER COLUMN id SET DEFAULT nextval('public.tenant_persons_id_seq'::regclass);


--
-- Name: tenants id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenants ALTER COLUMN id SET DEFAULT nextval('public.tenants_id_seq'::regclass);


--
-- Name: todos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todos ALTER COLUMN id SET DEFAULT nextval('public.todos_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: verification_sends id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_sends ALTER COLUMN id SET DEFAULT nextval('public.verification_sends_id_seq'::regclass);


--
-- Name: admin_accounts admin_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_accounts
    ADD CONSTRAINT admin_accounts_pkey PRIMARY KEY (id);


--
-- Name: admin_audits admin_audits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_audits
    ADD CONSTRAINT admin_audits_pkey PRIMARY KEY (id);


--
-- Name: agent_tool_call_audits agent_tool_call_audits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_tool_call_audits
    ADD CONSTRAINT agent_tool_call_audits_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: avatar_object_cleanups avatar_object_cleanups_object_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatar_object_cleanups
    ADD CONSTRAINT avatar_object_cleanups_object_key_key UNIQUE (object_key);


--
-- Name: avatar_object_cleanups avatar_object_cleanups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatar_object_cleanups
    ADD CONSTRAINT avatar_object_cleanups_pkey PRIMARY KEY (id);


--
-- Name: avatar_upload_intents avatar_upload_intents_object_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatar_upload_intents
    ADD CONSTRAINT avatar_upload_intents_object_key_key UNIQUE (object_key);


--
-- Name: avatar_upload_intents avatar_upload_intents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatar_upload_intents
    ADD CONSTRAINT avatar_upload_intents_pkey PRIMARY KEY (id);


--
-- Name: chat_conversations chat_conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_conversations
    ADD CONSTRAINT chat_conversations_pkey PRIMARY KEY (id);


--
-- Name: chat_messages chat_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_messages
    ADD CONSTRAINT chat_messages_pkey PRIMARY KEY (id);


--
-- Name: email_bindings email_bindings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_bindings
    ADD CONSTRAINT email_bindings_pkey PRIMARY KEY (id);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);


--
-- Name: join_requests join_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_pkey PRIMARY KEY (id);


--
-- Name: memberships memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (id);


--
-- Name: organization_memberships organization_memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_memberships
    ADD CONSTRAINT organization_memberships_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: real_name_verifications real_name_verifications_certify_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.real_name_verifications
    ADD CONSTRAINT real_name_verifications_certify_id_key UNIQUE (certify_id);


--
-- Name: real_name_verifications real_name_verifications_id_fingerprint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.real_name_verifications
    ADD CONSTRAINT real_name_verifications_id_fingerprint_key UNIQUE (id_fingerprint);


--
-- Name: real_name_verifications real_name_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.real_name_verifications
    ADD CONSTRAINT real_name_verifications_pkey PRIMARY KEY (id);


--
-- Name: revoked_user_tokens revoked_user_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.revoked_user_tokens
    ADD CONSTRAINT revoked_user_tokens_pkey PRIMARY KEY (token_hash);


--
-- Name: tenant_person_roles tenant_person_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_person_roles
    ADD CONSTRAINT tenant_person_roles_pkey PRIMARY KEY (id);


--
-- Name: tenant_persons tenant_persons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_persons
    ADD CONSTRAINT tenant_persons_pkey PRIMARY KEY (id);


--
-- Name: tenants tenants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_pkey PRIMARY KEY (id);


--
-- Name: todos todos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todos
    ADD CONSTRAINT todos_pkey PRIMARY KEY (id);


--
-- Name: memberships uq_memberships_user_tenant; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT uq_memberships_user_tenant UNIQUE (user_id, tenant_id);


--
-- Name: organization_memberships uq_organization_memberships_org_person; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_memberships
    ADD CONSTRAINT uq_organization_memberships_org_person UNIQUE (organization_id, person_id);


--
-- Name: tenant_person_roles uq_tenant_person_roles_tenant_person_role; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_person_roles
    ADD CONSTRAINT uq_tenant_person_roles_tenant_person_role UNIQUE (tenant_id, person_id, role);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: verification_challenges verification_challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_challenges
    ADD CONSTRAINT verification_challenges_pkey PRIMARY KEY (subject_key);


--
-- Name: verification_sends verification_sends_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_sends
    ADD CONSTRAINT verification_sends_pkey PRIMARY KEY (id);


--
-- Name: ix_admin_accounts_tenant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_admin_accounts_tenant_id ON public.admin_accounts USING btree (tenant_id);


--
-- Name: ix_admin_accounts_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_admin_accounts_username ON public.admin_accounts USING btree (username);


--
-- Name: ix_admin_audits_admin_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_admin_audits_admin_id ON public.admin_audits USING btree (admin_id);


--
-- Name: ix_agent_tool_call_audits_call_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_agent_tool_call_audits_call_id ON public.agent_tool_call_audits USING btree (call_id);


--
-- Name: ix_agent_tool_call_audits_conversation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_agent_tool_call_audits_conversation_id ON public.agent_tool_call_audits USING btree (conversation_id);


--
-- Name: ix_agent_tool_call_audits_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_agent_tool_call_audits_user_id ON public.agent_tool_call_audits USING btree (user_id);


--
-- Name: ix_audit_logs_action; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_logs_action ON public.audit_logs USING btree (action);


--
-- Name: ix_audit_logs_actor_admin_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_logs_actor_admin_id ON public.audit_logs USING btree (actor_admin_id);


--
-- Name: ix_audit_logs_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_logs_created_at ON public.audit_logs USING btree (created_at);


--
-- Name: ix_audit_logs_tenant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_audit_logs_tenant_id ON public.audit_logs USING btree (tenant_id);


--
-- Name: ix_avatar_object_cleanups_next_attempt_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_avatar_object_cleanups_next_attempt_at ON public.avatar_object_cleanups USING btree (next_attempt_at);


--
-- Name: ix_avatar_upload_intents_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_avatar_upload_intents_expires_at ON public.avatar_upload_intents USING btree (expires_at);


--
-- Name: ix_avatar_upload_intents_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_avatar_upload_intents_user_id ON public.avatar_upload_intents USING btree (user_id);


--
-- Name: ix_chat_conversations_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_chat_conversations_updated_at ON public.chat_conversations USING btree (updated_at);


--
-- Name: ix_chat_conversations_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_chat_conversations_user_id ON public.chat_conversations USING btree (user_id);


--
-- Name: ix_chat_messages_conversation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_chat_messages_conversation_id ON public.chat_messages USING btree (conversation_id);


--
-- Name: ix_email_bindings_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_email_bindings_email ON public.email_bindings USING btree (email);


--
-- Name: ix_email_bindings_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_email_bindings_user_id ON public.email_bindings USING btree (user_id);


--
-- Name: ix_events_start_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_events_start_at ON public.events USING btree (start_at);


--
-- Name: ix_events_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_events_user_id ON public.events USING btree (user_id);


--
-- Name: ix_join_requests_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_join_requests_created_at ON public.join_requests USING btree (created_at);


--
-- Name: ix_join_requests_person_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_join_requests_person_id ON public.join_requests USING btree (person_id);


--
-- Name: ix_join_requests_tenant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_join_requests_tenant_id ON public.join_requests USING btree (tenant_id);


--
-- Name: ix_join_requests_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_join_requests_user_id ON public.join_requests USING btree (user_id);


--
-- Name: ix_memberships_tenant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_memberships_tenant_id ON public.memberships USING btree (tenant_id);


--
-- Name: ix_memberships_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_memberships_user_id ON public.memberships USING btree (user_id);


--
-- Name: ix_organization_memberships_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_organization_memberships_organization_id ON public.organization_memberships USING btree (organization_id);


--
-- Name: ix_organization_memberships_person_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_organization_memberships_person_id ON public.organization_memberships USING btree (person_id);


--
-- Name: ix_organization_memberships_tenant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_organization_memberships_tenant_id ON public.organization_memberships USING btree (tenant_id);


--
-- Name: ix_organizations_parent_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_organizations_parent_id ON public.organizations USING btree (parent_id);


--
-- Name: ix_organizations_tenant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_organizations_tenant_id ON public.organizations USING btree (tenant_id);


--
-- Name: ix_real_name_verifications_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_real_name_verifications_user_id ON public.real_name_verifications USING btree (user_id);


--
-- Name: ix_revoked_user_tokens_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_revoked_user_tokens_expires_at ON public.revoked_user_tokens USING btree (expires_at);


--
-- Name: ix_tenant_person_roles_person_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_tenant_person_roles_person_id ON public.tenant_person_roles USING btree (person_id);


--
-- Name: ix_tenant_person_roles_tenant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_tenant_person_roles_tenant_id ON public.tenant_person_roles USING btree (tenant_id);


--
-- Name: ix_tenant_persons_personnel_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_tenant_persons_personnel_number ON public.tenant_persons USING btree (personnel_number);


--
-- Name: ix_tenant_persons_tenant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_tenant_persons_tenant_id ON public.tenant_persons USING btree (tenant_id);


--
-- Name: ix_tenant_persons_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_tenant_persons_user_id ON public.tenant_persons USING btree (user_id);


--
-- Name: ix_tenants_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_tenants_code ON public.tenants USING btree (code);


--
-- Name: ix_tenants_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_tenants_name ON public.tenants USING btree (name);


--
-- Name: ix_tenants_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_tenants_slug ON public.tenants USING btree (slug);


--
-- Name: ix_todos_due_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_todos_due_at ON public.todos USING btree (due_at);


--
-- Name: ix_todos_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_todos_user_id ON public.todos USING btree (user_id);


--
-- Name: ix_users_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_users_phone ON public.users USING btree (phone);


--
-- Name: ix_verification_sends_ip_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_verification_sends_ip_key ON public.verification_sends USING btree (ip_key);


--
-- Name: ix_verification_sends_sent_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_verification_sends_sent_at ON public.verification_sends USING btree (sent_at);


--
-- Name: ix_verification_sends_subject_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_verification_sends_subject_key ON public.verification_sends USING btree (subject_key);


--
-- Name: uq_join_requests_pending_person; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_join_requests_pending_person ON public.join_requests USING btree (person_id) WHERE ((status)::text = 'pending'::text);


--
-- Name: uq_join_requests_pending_user_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_join_requests_pending_user_tenant ON public.join_requests USING btree (tenant_id, user_id) WHERE ((status)::text = 'pending'::text);


--
-- Name: uq_tenant_persons_tenant_number; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_tenant_persons_tenant_number ON public.tenant_persons USING btree (tenant_id, personnel_number);


--
-- Name: uq_tenant_persons_tenant_user; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_tenant_persons_tenant_user ON public.tenant_persons USING btree (tenant_id, user_id) WHERE (user_id IS NOT NULL);


--
-- Name: admin_audits admin_audits_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_audits
    ADD CONSTRAINT admin_audits_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.admin_accounts(id);


--
-- Name: agent_tool_call_audits agent_tool_call_audits_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_tool_call_audits
    ADD CONSTRAINT agent_tool_call_audits_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.chat_conversations(id) ON DELETE SET NULL;


--
-- Name: agent_tool_call_audits agent_tool_call_audits_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_tool_call_audits
    ADD CONSTRAINT agent_tool_call_audits_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: audit_logs audit_logs_actor_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_admin_id_fkey FOREIGN KEY (actor_admin_id) REFERENCES public.admin_accounts(id) ON DELETE SET NULL;


--
-- Name: audit_logs audit_logs_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE SET NULL;


--
-- Name: avatar_upload_intents avatar_upload_intents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatar_upload_intents
    ADD CONSTRAINT avatar_upload_intents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: chat_conversations chat_conversations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_conversations
    ADD CONSTRAINT chat_conversations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: chat_messages chat_messages_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_messages
    ADD CONSTRAINT chat_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.chat_conversations(id);


--
-- Name: email_bindings email_bindings_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_bindings
    ADD CONSTRAINT email_bindings_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: events events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: admin_accounts fk_admin_accounts_tenant_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_accounts
    ADD CONSTRAINT fk_admin_accounts_tenant_id FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);


--
-- Name: join_requests join_requests_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.tenant_persons(id) ON DELETE CASCADE;


--
-- Name: join_requests join_requests_reviewed_by_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_reviewed_by_admin_id_fkey FOREIGN KEY (reviewed_by_admin_id) REFERENCES public.admin_accounts(id) ON DELETE SET NULL;


--
-- Name: join_requests join_requests_reviewed_by_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_reviewed_by_person_id_fkey FOREIGN KEY (reviewed_by_person_id) REFERENCES public.tenant_persons(id) ON DELETE SET NULL;


--
-- Name: join_requests join_requests_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: join_requests join_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.join_requests
    ADD CONSTRAINT join_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: memberships memberships_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: memberships memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: organization_memberships organization_memberships_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_memberships
    ADD CONSTRAINT organization_memberships_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_memberships organization_memberships_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_memberships
    ADD CONSTRAINT organization_memberships_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.tenant_persons(id) ON DELETE CASCADE;


--
-- Name: organization_memberships organization_memberships_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organization_memberships
    ADD CONSTRAINT organization_memberships_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: organizations organizations_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: organizations organizations_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: real_name_verifications real_name_verifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.real_name_verifications
    ADD CONSTRAINT real_name_verifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: tenant_person_roles tenant_person_roles_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_person_roles
    ADD CONSTRAINT tenant_person_roles_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.tenant_persons(id) ON DELETE CASCADE;


--
-- Name: tenant_person_roles tenant_person_roles_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_person_roles
    ADD CONSTRAINT tenant_person_roles_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: tenant_persons tenant_persons_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_persons
    ADD CONSTRAINT tenant_persons_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: tenant_persons tenant_persons_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_persons
    ADD CONSTRAINT tenant_persons_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: todos todos_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todos
    ADD CONSTRAINT todos_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- PostgreSQL database dump complete
--




-- Department identity schema (also supplied as an incremental migration).
-- Department identities are opt-in; existing tenant memberships are not implicitly claimed.
-- Apply once, transactionally, after backing up and reviewing the existing database.
ALTER TABLE public.organizations ADD COLUMN deleted_at timestamptz;
ALTER TABLE public.organizations ADD COLUMN public_department_id bigint;
UPDATE public.organizations SET public_department_id=id;
ALTER TABLE public.organizations ADD CONSTRAINT organizations_tenant_public_department_unique UNIQUE (tenant_id, public_department_id);
ALTER TABLE public.tenants ADD COLUMN cancelled_at timestamptz;
ALTER TABLE public.tenants ADD COLUMN department_model boolean NOT NULL DEFAULT false;
ALTER TABLE public.organizations ADD CONSTRAINT organizations_tenant_id_id_unique UNIQUE (tenant_id, id);
ALTER TABLE public.tenant_persons ADD CONSTRAINT tenant_persons_tenant_id_id_unique UNIQUE (tenant_id, id);

CREATE TABLE public.department_accounts (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    tenant_id integer NOT NULL REFERENCES public.tenants(id),
    department_id integer NOT NULL,
    person_id integer NOT NULL,
    user_id integer REFERENCES public.users(id),
    role varchar(16) NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin', 'primary')), 
    status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked')),
    password_hash varchar(255),
    password_expires_at timestamptz,
    failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    locked_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT department_account_binding_state CHECK ((status = 'active') = (user_id IS NOT NULL)),
    CONSTRAINT department_account_credential_state CHECK ((password_hash IS NULL) = (password_expires_at IS NULL)),
    CONSTRAINT department_account_no_active_password CHECK (status <> 'active' OR password_hash IS NULL),
    CONSTRAINT department_account_unique_person UNIQUE (department_id, person_id),
    CONSTRAINT department_account_department_tenant_fk FOREIGN KEY (tenant_id, department_id) REFERENCES public.organizations(tenant_id, id),
    CONSTRAINT department_account_person_tenant_fk FOREIGN KEY (tenant_id, person_id) REFERENCES public.tenant_persons(tenant_id, id)
);
CREATE UNIQUE INDEX department_one_primary ON public.department_accounts(department_id) WHERE role = 'primary' AND status <> 'revoked';
CREATE INDEX department_accounts_person_binding ON public.department_accounts(tenant_id, person_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX department_accounts_user ON public.department_accounts(user_id) WHERE user_id IS NOT NULL;

CREATE TABLE public.department_audits (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    actor_user_id integer REFERENCES public.users(id) ON DELETE SET NULL,
    actor_admin_id integer REFERENCES public.admin_accounts(id) ON DELETE SET NULL,
    tenant_id integer NOT NULL REFERENCES public.tenants(id),
    department_id integer NOT NULL,
    action varchar(80) NOT NULL,
    target_id bigint,
    result varchar(16) NOT NULL,
    detail jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, department_id) REFERENCES public.organizations(tenant_id, id),
    CHECK ((actor_user_id IS NOT NULL)::int + (actor_admin_id IS NOT NULL)::int <= 1)
);
CREATE INDEX department_audits_scope ON public.department_audits(tenant_id, department_id, created_at DESC);

CREATE TABLE public.organization_content (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    tenant_id integer NOT NULL REFERENCES public.tenants(id),
    kind varchar(16) NOT NULL CHECK (kind IN ('event','todo')),
    title varchar(300) NOT NULL,
    notes text,
    scheduled_at timestamptz,
    creator_user_id integer REFERENCES public.users(id) ON DELETE SET NULL,
    deleted boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT organization_content_event_time CHECK (kind <> 'event' OR scheduled_at IS NOT NULL),
    UNIQUE (tenant_id, id)
);
CREATE TABLE public.organization_content_audiences (
    tenant_id integer NOT NULL,
    content_id bigint NOT NULL,
    department_id integer NOT NULL,
    PRIMARY KEY (content_id, department_id),
    FOREIGN KEY (tenant_id, content_id) REFERENCES public.organization_content(tenant_id,id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, department_id) REFERENCES public.organizations(tenant_id,id)
);
CREATE INDEX organization_content_audience_lookup ON public.organization_content_audiences(tenant_id,department_id,content_id);
CREATE TABLE public.organization_todo_completions (
    content_id bigint NOT NULL REFERENCES public.organization_content(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    completed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (content_id,user_id)
);

CREATE TABLE public.organization_feedback (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    tenant_id integer NOT NULL,
    department_id integer NOT NULL,
    account_id bigint NOT NULL REFERENCES public.department_accounts(id),
    author_user_id integer REFERENCES public.users(id) ON DELETE SET NULL,
    message text NOT NULL CHECK (length(message) BETWEEN 1 AND 4000),
    status varchar(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
    resolution text,
    resolved_by_user_id integer REFERENCES public.users(id) ON DELETE SET NULL,
    resolved_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id,department_id) REFERENCES public.organizations(tenant_id,id)
);
CREATE INDEX organization_feedback_scope ON public.organization_feedback(tenant_id,department_id,created_at DESC);

CREATE TABLE public.user_login_passwords (
    user_id integer PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    password_hash varchar(255) NOT NULL,
    failed_attempts integer NOT NULL DEFAULT 0,
    locked_until timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.department_password_attempts (
    subject_hash varchar(64) NOT NULL,
    ip_hash varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX department_password_attempts_subject ON public.department_password_attempts(subject_hash,created_at);
CREATE INDEX department_password_attempts_ip ON public.department_password_attempts(ip_hash,created_at);

CREATE TABLE public.organization_notifications (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    tenant_id integer NOT NULL REFERENCES public.tenants(id),
    department_id integer NOT NULL,
    message varchar(500) NOT NULL,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id,department_id) REFERENCES public.organizations(tenant_id,id)
);
CREATE INDEX organization_notifications_user ON public.organization_notifications(user_id,created_at DESC);

CREATE INDEX organization_content_tenant_page ON public.organization_content(tenant_id,id DESC) WHERE NOT deleted;
CREATE INDEX organization_feedback_tenant_page ON public.organization_feedback(tenant_id,id DESC);
CREATE INDEX department_audits_tenant_page ON public.department_audits(tenant_id,id DESC);
CREATE INDEX organization_notifications_user_page ON public.organization_notifications(user_id,id DESC);

-- SMS outbox and tenant admin person links (also supplied as an incremental migration).
-- Apply once, transactionally, after backing up and reviewing the existing database.
-- The application marks sms_outbox rows as sent only after the surrounding business
-- transaction commits, so a code is never delivered for rolled-back state.

CREATE TABLE public.sms_outbox (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    tenant_id bigint,
    kind varchar(40) NOT NULL,
    subject_key varchar(128) NOT NULL,
    phone varchar(40) NOT NULL,
    payload text,
    status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    last_error varchar(200),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz
);
CREATE INDEX sms_outbox_pending ON public.sms_outbox(next_attempt_at) WHERE status = 'pending';
CREATE INDEX sms_outbox_subject ON public.sms_outbox(subject_key);

CREATE TABLE public.claim_rate_limits (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL,
    ip_key varchar(128) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX claim_rate_limits_user ON public.claim_rate_limits(user_id, created_at DESC);
CREATE INDEX claim_rate_limits_ip ON public.claim_rate_limits(ip_key, created_at DESC);

CREATE TABLE public.tenant_admin_persons (
    admin_id integer PRIMARY KEY REFERENCES public.admin_accounts(id) ON DELETE CASCADE,
    tenant_id integer NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    person_id integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tenant_admin_person_unique UNIQUE (tenant_id, person_id),
    FOREIGN KEY (tenant_id, person_id) REFERENCES public.tenant_persons(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX tenant_admin_persons_tenant ON public.tenant_admin_persons(tenant_id);

-- Backfill only explicit tenant administrators that already carry the tenant_admin
-- person role. Unrelated people who merely reuse a predictable number are not linked,
-- so they never gain administrator access through the legacy convention.
-- Link only people that already act as tenant administrators (tenant_admin role) or as
-- organization owners (manager membership). An unrelated person who merely reused the
-- predictable number keeps its record but is neither linked nor granted a role.
INSERT INTO public.tenant_admin_persons(tenant_id, admin_id, person_id)
SELECT DISTINCT a.tenant_id, a.id, p.id
FROM public.admin_accounts a
JOIN public.tenant_persons p ON p.tenant_id = a.tenant_id AND p.personnel_number = 'admin-' || a.id
WHERE a.tenant_id IS NOT NULL
  AND (EXISTS(SELECT 1 FROM public.tenant_person_roles r
              WHERE r.tenant_id = p.tenant_id AND r.person_id = p.id AND r.role = 'tenant_admin')
       OR EXISTS(SELECT 1 FROM public.organization_memberships m
                 WHERE m.tenant_id = p.tenant_id AND m.person_id = p.id AND m.role = 'manager'))
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 20261210 增量迁移的基线等价内容（新建空库使用本文件；已有库请执行
-- database/migrations/ 下的同名迁移，不要两者重复执行）
-- ---------------------------------------------------------------------------

ALTER TABLE public.organization_memberships
    ADD CONSTRAINT organization_memberships_tenant_organization_fk
    FOREIGN KEY (tenant_id, organization_id)
    REFERENCES public.organizations (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE public.organization_memberships
    ADD CONSTRAINT organization_memberships_tenant_person_fk
    FOREIGN KEY (tenant_id, person_id)
    REFERENCES public.tenant_persons (tenant_id, id) ON DELETE CASCADE;

ALTER TABLE public.join_requests
    ADD CONSTRAINT join_requests_tenant_person_fk
    FOREIGN KEY (tenant_id, person_id)
    REFERENCES public.tenant_persons (tenant_id, id) ON DELETE CASCADE;

-- 列级 SET NULL 需要 PostgreSQL 15+，保证 tenant_id 仍为 NOT NULL。
ALTER TABLE public.join_requests
    ADD CONSTRAINT join_requests_tenant_reviewer_person_fk
    FOREIGN KEY (tenant_id, reviewed_by_person_id)
    REFERENCES public.tenant_persons (tenant_id, id)
    ON DELETE SET NULL (reviewed_by_person_id);

COMMENT ON TABLE public.organization_feedback IS
    '组织反馈记录。保留策略：自 created_at 起最多保留 24 个月，到期由保留任务删除；个人账号注销后保留反馈正文与处理记录，但不得再通过 account_id 关联到原人员的工号/学号。';

COMMENT ON COLUMN public.organization_feedback.account_id IS
    '提交反馈时的部门账号。仅用于组织内部责任追溯；关联用户账号注销后，读取路径必须显示匿名占位（如“已注销成员”），不得返回 personnel_number。';

COMMENT ON COLUMN public.organization_feedback.author_user_id IS
    '个人用户 ID。用户注销时由 users 外键 ON DELETE SET NULL 置空，置空本身不构成完整匿名化（account_id 仍可回溯工号）。';

COMMENT ON COLUMN public.organization_feedback.message IS
    '反馈正文。组织履职记录，账号注销后保留；管理员提交或转述的第三方个人信息仍按最小化原则处理。';

-- ---------------------------------------------------------------------------
-- 20261212 增量迁移的基线等价内容（新建空库使用本文件；已有库请执行
-- database/migrations/20261212_event_todo_attachments.sql，不要两者重复执行）
-- ---------------------------------------------------------------------------

CREATE TABLE public.attachments (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    event_id integer REFERENCES public.events(id) ON DELETE CASCADE,
    todo_id integer REFERENCES public.todos(id) ON DELETE CASCADE,
    upload_id varchar(36) NOT NULL UNIQUE,
    object_key varchar(512) NOT NULL UNIQUE,
    file_name varchar(255) NOT NULL,
    content_type varchar(100) NOT NULL,
    size_bytes integer NOT NULL CHECK (size_bytes > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT attachments_owner_check CHECK (num_nonnulls(event_id, todo_id) <= 1)
);
CREATE INDEX attachments_user ON public.attachments(user_id);
CREATE INDEX attachments_event ON public.attachments(event_id) WHERE event_id IS NOT NULL;
CREATE INDEX attachments_todo ON public.attachments(todo_id) WHERE todo_id IS NOT NULL;
CREATE INDEX attachments_orphan ON public.attachments(created_at) WHERE event_id IS NULL AND todo_id IS NULL;

CREATE TABLE public.attachment_upload_intents (
    id varchar(36) PRIMARY KEY,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    object_key varchar(512) NOT NULL UNIQUE,
    file_name varchar(255) NOT NULL,
    content_type varchar(100) NOT NULL,
    expected_size integer NOT NULL,
    expires_at timestamptz NOT NULL,
    completed_at timestamptz
);
CREATE INDEX attachment_upload_intents_user ON public.attachment_upload_intents(user_id);
CREATE INDEX attachment_upload_intents_expiry ON public.attachment_upload_intents(expires_at);

CREATE TABLE public.attachment_object_cleanups (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    object_key varchar(512) NOT NULL UNIQUE,
    attempts integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attachment_object_cleanups_due ON public.attachment_object_cleanups(next_attempt_at);

COMMENT ON TABLE public.attachments IS
    '个人日程/待办附件元数据。event_id 与 todo_id 至多一个非空；两者都为空表示上传完成但尚未绑定，由清理任务在宽限期后删除。';
COMMENT ON TABLE public.attachment_upload_intents IS
    '附件预签名上传授权。object_key 指向 staging 对象；completed_at 非空后由附件行持有最终对象。';
COMMENT ON TABLE public.attachment_object_cleanups IS
    '待删除的对象存储键。清理任务在事务外删除对象，失败按退避重试。';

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

-- Tenant administrators are claimed by personal accounts independently of departments.
CREATE TABLE public.tenant_administrator_identities (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    tenant_id integer NOT NULL REFERENCES public.tenants(id),
    person_id integer NOT NULL,
    user_id integer REFERENCES public.users(id),
    status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','revoked')),
    password_hash varchar(255),
    password_expires_at timestamptz,
    failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    locked_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id,person_id) REFERENCES public.tenant_persons(tenant_id,id),
    UNIQUE (tenant_id,person_id),
    CHECK ((status='active') = (user_id IS NOT NULL)),
    CHECK ((password_hash IS NULL) = (password_expires_at IS NULL)),
    CHECK (status <> 'active' OR password_hash IS NULL)
);
CREATE INDEX tenant_administrator_identities_user ON public.tenant_administrator_identities(user_id) WHERE status='active';
