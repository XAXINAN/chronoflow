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
    disabled boolean NOT NULL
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
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id integer NOT NULL,
    actor_admin_id integer,
    actor_kind character varying(20) NOT NULL,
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
-- Name: email_bindings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_bindings (
    id integer NOT NULL,
    user_id integer NOT NULL,
    email text NOT NULL,
    email_index character varying(64) NOT NULL,
    CONSTRAINT email_bindings_encrypted_check CHECK (email LIKE 'cf1.%' AND email_index ~ '^[0-9a-f]{64}$'),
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
    protected_payload text NOT NULL,
    CONSTRAINT events_encrypted_check CHECK (protected_payload LIKE 'cf1.%' AND title='' AND notes IS NULL AND place_name IS NULL AND address IS NULL AND latitude IS NULL AND longitude IS NULL),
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
    longitude double precision,
    protected_payload text NOT NULL,
    CONSTRAINT todos_encrypted_check CHECK (protected_payload LIKE 'cf1.%' AND title='' AND place_name IS NULL AND latitude IS NULL AND longitude IS NULL)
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
    chronoflow_number character varying(20) NOT NULL CONSTRAINT users_chronoflow_number_check CHECK (chronoflow_number ~ '^[A-Za-z0-9_]{6,20}$'),
    chronoflow_number_changed_at timestamp with time zone,
    phone text NOT NULL,
    phone_index character varying(64) NOT NULL,
    CONSTRAINT users_phone_encrypted_check CHECK (phone LIKE 'cf1.%' AND phone_index ~ '^[0-9a-f]{64}$'),
    disabled boolean NOT NULL,
    age_confirmed_at timestamp with time zone,
    legal_policy_version character varying(32),
    legal_policy_accepted_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    nickname character varying(40),
    nickname_updated_at timestamp with time zone,
    avatar_key character varying(512)
);


-- Active numbers have a NULL expiry; released numbers stay reserved until expiry.
CREATE TABLE public.chronoflow_number_claims (
    number_key character varying(20) COLLATE "C" PRIMARY KEY,
    reserved_until timestamp with time zone,
    CONSTRAINT chronoflow_number_claims_format CHECK (number_key ~ '^[A-Za-z0-9_]{6,20}$')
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
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Name: avatar_object_cleanups id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatar_object_cleanups ALTER COLUMN id SET DEFAULT nextval('public.avatar_object_cleanups_id_seq'::regclass);




--
-- Name: email_bindings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_bindings ALTER COLUMN id SET DEFAULT nextval('public.email_bindings_id_seq'::regclass);


--
-- Name: events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events ALTER COLUMN id SET DEFAULT nextval('public.events_id_seq'::regclass);


--
-- Name: real_name_verifications id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.real_name_verifications ALTER COLUMN id SET DEFAULT nextval('public.real_name_verifications_id_seq'::regclass);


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
-- Name: todos todos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todos
    ADD CONSTRAINT todos_pkey PRIMARY KEY (id);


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
-- Name: ix_admin_accounts_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_admin_accounts_username ON public.admin_accounts USING btree (username);


--
-- Name: ix_admin_audits_admin_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_admin_audits_admin_id ON public.admin_audits USING btree (admin_id);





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
-- Name: ix_real_name_verifications_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_real_name_verifications_user_id ON public.real_name_verifications USING btree (user_id);


--
-- Name: ix_revoked_user_tokens_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_revoked_user_tokens_expires_at ON public.revoked_user_tokens USING btree (expires_at);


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

CREATE UNIQUE INDEX ix_users_chronoflow_number ON public.users USING btree (chronoflow_number COLLATE "C");
CREATE UNIQUE INDEX ix_users_phone_index ON public.users (phone_index) WHERE phone_index IS NOT NULL;
CREATE UNIQUE INDEX ix_email_bindings_email_index ON public.email_bindings (email_index) WHERE email_index IS NOT NULL;

CREATE TABLE public.user_phone_fragments (
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    fragment_index varchar(64) NOT NULL,
    PRIMARY KEY (user_id, fragment_index)
);
CREATE INDEX ix_user_phone_fragments_lookup ON public.user_phone_fragments(fragment_index, user_id);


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
-- Name: admin_audits admin_audits_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_audits
    ADD CONSTRAINT admin_audits_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.admin_accounts(id);




--
-- Name: audit_logs audit_logs_actor_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_admin_id_fkey FOREIGN KEY (actor_admin_id) REFERENCES public.admin_accounts(id) ON DELETE SET NULL;


--
-- Name: avatar_upload_intents avatar_upload_intents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatar_upload_intents
    ADD CONSTRAINT avatar_upload_intents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;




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
-- Name: real_name_verifications real_name_verifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.real_name_verifications
    ADD CONSTRAINT real_name_verifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: todos todos_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.todos
    ADD CONSTRAINT todos_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- PostgreSQL database dump complete
--




CREATE TABLE public.user_login_passwords (
    user_id integer PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    password_hash varchar(255) NOT NULL,
    failed_attempts integer NOT NULL DEFAULT 0,
    locked_until timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.personal_password_attempts (
    subject_hash varchar(64) NOT NULL,
    ip_hash varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX personal_password_attempts_subject ON public.personal_password_attempts(subject_hash,created_at);
CREATE INDEX personal_password_attempts_ip ON public.personal_password_attempts(ip_hash,created_at);

CREATE TABLE public.sms_outbox (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    kind varchar(40) NOT NULL,
    subject_key varchar(128) NOT NULL,
    phone text NOT NULL,
    phone_protected boolean NOT NULL DEFAULT false,
    CONSTRAINT sms_outbox_phone_encrypted_check CHECK (phone_protected AND phone LIKE 'cf1.%'),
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

-- Idempotency records for atomic multi-event creation.
CREATE TABLE public.event_batch_requests (
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    request_id varchar(100) NOT NULL,
    payload_hash text NOT NULL CONSTRAINT event_batch_hash_encrypted_check CHECK (payload_hash LIKE 'cf1.%'),
    event_ids text NOT NULL,
    PRIMARY KEY (user_id, request_id)
);


-- 20261224 architecture hardening (baseline from the incremental migration)

CREATE TABLE IF NOT EXISTS public.schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

-- Existing databases have already applied the earlier dated files manually.
INSERT INTO public.schema_migrations(version) VALUES
    ('20261209_department_accounts'),
    ('20261210_organization_feedback_retention'),
    ('20261210_sms_outbox_and_admin_links'),
    ('20261210_tenant_scoped_relations'),
    ('20261212_event_todo_attachments'),
    ('20261214_retention_purge_functions'),
    ('20261216_tenant_administrator_identities'),
    ('20261218_event_batch_requests'),
    ('20261218_remove_conversations'),
    ('20261219_remove_organization'),
    ('20261220_sensitive_record_payloads'),
    ('20261221_chronoflow_numbers'),
    ('20261222_contact_encryption_storage'),
    ('20261223_seal_sensitive_data'),
    ('20261224_architecture_hardening'),
    ('20261225_number_claims')
ON CONFLICT (version) DO NOTHING;

-- Account token versions move out of the revocation ledger into typed tables.
CREATE TABLE IF NOT EXISTS public.user_token_versions (
    user_id integer PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    version bigint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.admin_token_versions (
    admin_id integer PRIMARY KEY REFERENCES public.admin_accounts(id) ON DELETE CASCADE,
    version bigint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.user_token_versions(user_id, version)
SELECT split_part(token_hash, ':', 2)::integer, max(split_part(token_hash, ':', 3)::bigint)
FROM public.revoked_user_tokens
WHERE token_hash ~ '^uv:[0-9]+:[0-9]+$'
GROUP BY 1
ON CONFLICT (user_id) DO UPDATE
SET version = GREATEST(public.user_token_versions.version, EXCLUDED.version),
    updated_at = now();
INSERT INTO public.admin_token_versions(admin_id, version)
SELECT split_part(token_hash, ':', 2)::integer, max(split_part(token_hash, ':', 3)::bigint)
FROM public.revoked_user_tokens
WHERE token_hash ~ '^av:[0-9]+:[0-9]+$'
GROUP BY 1
ON CONFLICT (admin_id) DO UPDATE
SET version = GREATEST(public.admin_token_versions.version, EXCLUDED.version),
    updated_at = now();
DELETE FROM public.revoked_user_tokens
WHERE token_hash LIKE 'uv:%' OR token_hash LIKE 'av:%';

-- Idempotency rows need a retention timestamp; JSON documents get typed storage.
ALTER TABLE public.event_batch_requests
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.event_batch_requests
    ALTER COLUMN event_ids TYPE jsonb USING event_ids::jsonb;
ALTER TABLE public.events
    ALTER COLUMN recurrence TYPE jsonb USING recurrence::jsonb;
ALTER TABLE public.events
    ALTER COLUMN skipped_dates TYPE jsonb USING skipped_dates::jsonb;

-- Hot list/filter paths. Single-column indexes covered by these are removed below.
CREATE INDEX IF NOT EXISTS ix_events_user_start ON public.events(user_id, start_at, id);
CREATE INDEX IF NOT EXISTS ix_todos_user_completed_created
    ON public.todos(user_id, completed, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_audit_logs_action_id ON public.audit_logs(action, id DESC);
CREATE INDEX IF NOT EXISTS ix_audit_logs_action_target
    ON public.audit_logs(action, target_type, target_id, id DESC);
CREATE INDEX IF NOT EXISTS ix_verification_sends_subject_sent
    ON public.verification_sends(subject_key, sent_at DESC);
CREATE INDEX IF NOT EXISTS ix_verification_sends_ip_sent
    ON public.verification_sends(ip_key, sent_at DESC);
CREATE INDEX IF NOT EXISTS ix_verification_challenges_expires_at
    ON public.verification_challenges(expires_at);
CREATE INDEX IF NOT EXISTS ix_personal_password_attempts_created_at
    ON public.personal_password_attempts(created_at);
CREATE INDEX IF NOT EXISTS ix_event_batch_requests_created_at
    ON public.event_batch_requests(created_at);
CREATE INDEX IF NOT EXISTS ix_sms_outbox_status_updated
    ON public.sms_outbox(status, updated_at) WHERE status IN ('sent', 'failed');
CREATE INDEX IF NOT EXISTS ix_revoked_user_tokens_expires_at
    ON public.revoked_user_tokens(expires_at);

DROP INDEX IF EXISTS public.ix_events_start_at;
DROP INDEX IF EXISTS public.ix_events_user_id;
DROP INDEX IF EXISTS public.ix_todos_due_at;
DROP INDEX IF EXISTS public.ix_todos_user_id;
DROP INDEX IF EXISTS public.ix_verification_sends_subject_key;
DROP INDEX IF EXISTS public.ix_verification_sends_ip_key;
DROP INDEX IF EXISTS public.ix_audit_logs_action;

-- Ciphertext is randomized, so the old unique ciphertext indexes did not
-- enforce phone/email uniqueness; the blind indexes do.
DROP INDEX IF EXISTS public.ix_users_phone;
DROP INDEX IF EXISTS public.ix_email_bindings_email;
DROP INDEX IF EXISTS public.ix_users_phone_index;
DROP INDEX IF EXISTS public.ix_email_bindings_email_index;
CREATE UNIQUE INDEX ix_users_phone_index ON public.users(phone_index);
CREATE UNIQUE INDEX ix_email_bindings_email_index ON public.email_bindings(email_index);

-- Attachment owner consistency at the database boundary.
ALTER TABLE public.events ADD CONSTRAINT events_user_id_id_key UNIQUE (user_id, id);
ALTER TABLE public.todos ADD CONSTRAINT todos_user_id_id_key UNIQUE (user_id, id);
ALTER TABLE public.attachments DROP CONSTRAINT IF EXISTS attachments_event_id_fkey;
ALTER TABLE public.attachments DROP CONSTRAINT IF EXISTS attachments_todo_id_fkey;
ALTER TABLE public.attachments ADD CONSTRAINT attachments_event_owner_fkey
    FOREIGN KEY (user_id, event_id) REFERENCES public.events(user_id, id) ON DELETE CASCADE;
ALTER TABLE public.attachments ADD CONSTRAINT attachments_todo_owner_fkey
    FOREIGN KEY (user_id, todo_id) REFERENCES public.todos(user_id, id) ON DELETE CASCADE;

-- Stricter format checks for versioned AES-GCM envelopes.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_phone_encrypted_check;
ALTER TABLE public.users ADD CONSTRAINT users_phone_encrypted_check
    CHECK (phone ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$' AND phone_index ~ '^[0-9a-f]{64}$');
ALTER TABLE public.email_bindings DROP CONSTRAINT IF EXISTS email_bindings_encrypted_check;
ALTER TABLE public.email_bindings ADD CONSTRAINT email_bindings_encrypted_check
    CHECK (email ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$' AND email_index ~ '^[0-9a-f]{64}$');
ALTER TABLE public.sms_outbox DROP CONSTRAINT IF EXISTS sms_outbox_phone_encrypted_check;
ALTER TABLE public.sms_outbox ADD CONSTRAINT sms_outbox_phone_encrypted_check
    CHECK (phone_protected AND phone ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$');
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_encrypted_check;
ALTER TABLE public.events ADD CONSTRAINT events_encrypted_check
    CHECK (protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$'
        AND title = '' AND notes IS NULL AND place_name IS NULL AND address IS NULL
        AND latitude IS NULL AND longitude IS NULL);
ALTER TABLE public.todos DROP CONSTRAINT IF EXISTS todos_encrypted_check;
ALTER TABLE public.todos ADD CONSTRAINT todos_encrypted_check
    CHECK (protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$'
        AND title = '' AND place_name IS NULL AND latitude IS NULL AND longitude IS NULL);
ALTER TABLE public.event_batch_requests DROP CONSTRAINT IF EXISTS event_batch_hash_encrypted_check;
ALTER TABLE public.event_batch_requests ADD CONSTRAINT event_batch_hash_encrypted_check
    CHECK (payload_hash ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$');

COMMENT ON TABLE public.schema_migrations IS '已应用的数据库迁移版本台账；按版本记录，不按文件名重放历史组织迁移。';
COMMENT ON TABLE public.user_token_versions IS '用户令牌版本计数器；每次停用、换绑手机号或改密后递增，旧令牌据此失效。';
COMMENT ON TABLE public.admin_token_versions IS '管理员令牌版本计数器；停用管理员后递增。';
COMMENT ON TABLE public.revoked_user_tokens IS '已撤销的 JWT 哈希及到期时间；不保存账户版本计数器。';

-- User-owned rows cascade from users; object keys are still queued by the application first.
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_user_id_fkey;
ALTER TABLE public.events ADD CONSTRAINT events_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE public.todos DROP CONSTRAINT IF EXISTS todos_user_id_fkey;
ALTER TABLE public.todos ADD CONSTRAINT todos_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE public.email_bindings DROP CONSTRAINT IF EXISTS email_bindings_user_id_fkey;
ALTER TABLE public.email_bindings ADD CONSTRAINT email_bindings_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
ALTER TABLE public.real_name_verifications DROP CONSTRAINT IF EXISTS real_name_verifications_user_id_fkey;
ALTER TABLE public.real_name_verifications ADD CONSTRAINT real_name_verifications_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS ix_avatar_object_cleanups_due ON public.avatar_object_cleanups(next_attempt_at, id);
DROP INDEX IF EXISTS public.ix_avatar_object_cleanups_next_attempt_at;
CREATE INDEX IF NOT EXISTS ix_attachment_object_cleanups_due ON public.attachment_object_cleanups(next_attempt_at, id);
DROP INDEX IF EXISTS public.attachment_object_cleanups_due;

ALTER TABLE public.audit_logs ALTER COLUMN detail TYPE jsonb USING detail::jsonb;

ALTER TABLE public.real_name_verifications
    DROP CONSTRAINT IF EXISTS real_name_encrypted_format_check;
ALTER TABLE public.real_name_verifications
    ADD CONSTRAINT real_name_encrypted_format_check CHECK (
        (encrypted_name IS NULL OR encrypted_name ~ '^[A-Za-z0-9_-]+={0,2}$')
        AND (encrypted_id_number IS NULL OR encrypted_id_number ~ '^[A-Za-z0-9_-]+={0,2}$')
        AND (id_fingerprint IS NULL OR id_fingerprint ~ '^[0-9a-f]{64}$')
    );
