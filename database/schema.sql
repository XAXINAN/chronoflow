-- ChronoFlow 第一版（Version 1）PostgreSQL 17 schema. Apply only to a new, empty database.
-- 单一初始化基线：不包含增量迁移文件，也不维护 schema_migrations 迁移记录。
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
    start_at timestamp with time zone,
    end_at timestamp with time zone,
    notes text,
    place_name character varying(200),
    address character varying(500),
    latitude double precision,
    longitude double precision,
    recurrence text,
    reminder_minutes integer,
    skipped_dates text NOT NULL,
    protected_payload text NOT NULL,
    CONSTRAINT events_time_present_check CHECK (start_at IS NOT NULL OR end_at IS NOT NULL),
    CONSTRAINT events_time_order_check CHECK (start_at IS NULL OR end_at IS NULL OR end_at >= start_at),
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
-- 个人日程/待办附件及对象清理队列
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
-- 审计保留期清理函数（仅供独立维护账号/任务使用）。
-- audit_logs 对业务运行角色 chronoflow_app 是只增不改（仅 SELECT/INSERT），
-- 且不向运行角色授予本函数的 EXECUTE；运行角色无法调用它删除审计。
-- 平台审计的保留与清理由部署方管理（PRD 3.10 / TR-SEC-06）。本 SECURITY
-- DEFINER 函数按保留期下限（当前 12 个月）批量删除 audit_logs 中早于 cutoff
-- 的到期记录，并拒绝比 12 个月更短的保留期，防止误配置或调用方越权。
-- 该函数应由部署方独立的维护账号/任务执行（非 chronoflow_app），并在清理
-- 前后把操作写入二次审计（独立于 audit_logs 的防篡改审计存储或运维访问
-- 日志），保留"谁在何时删除了哪些审计记录"的凭据。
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


-- Account token versions are kept separately from the revoked-token ledger.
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

-- JSON documents and their indexes.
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
CREATE INDEX IF NOT EXISTS ix_events_user_anchor ON public.events(user_id, (COALESCE(start_at, end_at)), id);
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

COMMENT ON TABLE public.user_token_versions IS '用户令牌版本计数器；每次登录成功、停用、换绑手机号或改密后递增，旧令牌据此失效。';
COMMENT ON TABLE public.admin_token_versions IS '管理员令牌版本计数器；停用管理员后递增。';
COMMENT ON TABLE public.revoked_user_tokens IS '已撤销的 JWT 哈希及到期时间；不保存账户版本计数器。';

-- App announcements shown in the public in-app dialog (includes login/loading screens).
CREATE TABLE IF NOT EXISTS public.app_announcements (
    id bigserial PRIMARY KEY,
    title character varying(200) NOT NULL,
    body text NOT NULL,
    level character varying(16) NOT NULL DEFAULT 'info' CHECK (level IN ('info','warning','critical')),
    kind character varying(32) NOT NULL DEFAULT 'notice' CHECK (kind IN ('notice','software_update')),
    dismissible boolean NOT NULL DEFAULT true,
    action_label character varying(40),
    action_url character varying(1000),
    min_version_code integer,
    max_version_code integer,
    active boolean NOT NULL DEFAULT true,
    expires_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);
-- Existing databases created before announcement kinds existed.
ALTER TABLE public.app_announcements
    ADD COLUMN IF NOT EXISTS kind character varying(32) NOT NULL DEFAULT 'notice';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint
         WHERE conrelid = 'public.app_announcements'::regclass
           AND conname = 'app_announcements_kind_check'
    ) THEN
        ALTER TABLE public.app_announcements
            ADD CONSTRAINT app_announcements_kind_check
            CHECK (kind IN ('notice', 'software_update'));
    END IF;
END $$;

-- Admin-controlled release availability. A disabled version gets a forced in-app update announcement.
CREATE TABLE IF NOT EXISTS public.app_release_versions (
    version_code integer PRIMARY KEY CHECK (version_code > 0),
    version character varying(32) NOT NULL,
    disabled boolean NOT NULL DEFAULT false,
    disabled_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);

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

-- ---------------------------------------------------------------------------
-- Groups: membership, invitations, announcements, shared events/todos,
-- per-occurrence read receipts and per-member completion/feedback.
-- ---------------------------------------------------------------------------
CREATE TABLE public.groups (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    owner_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    name character varying(100) NOT NULL DEFAULT '',
    join_mode character varying(16) NOT NULL DEFAULT 'direct'
        CONSTRAINT groups_join_mode_check CHECK (join_mode IN ('direct', 'approval')),
    invite_code character varying(32) NOT NULL UNIQUE,
    invite_code_version integer NOT NULL DEFAULT 1,
    avatar_key character varying(512),
    protected_payload text NOT NULL
        CONSTRAINT groups_encrypted_check CHECK (protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$' AND name = ''),
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX ix_groups_owner ON public.groups(owner_id);

CREATE TABLE public.group_members (
    group_id bigint NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role character varying(16) NOT NULL DEFAULT 'member'
        CONSTRAINT group_members_role_check CHECK (role IN ('owner', 'admin', 'member')),
    status character varying(16) NOT NULL DEFAULT 'active'
        CONSTRAINT group_members_status_check CHECK (status IN ('active', 'left', 'removed')),
    joined_at timestamp with time zone NOT NULL DEFAULT now(),
    left_at timestamp with time zone,
    removed_at timestamp with time zone,
    ever_removed boolean NOT NULL DEFAULT false,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (group_id, user_id)
);
CREATE UNIQUE INDEX ix_group_members_one_owner
    ON public.group_members(group_id) WHERE role = 'owner' AND status = 'active';
CREATE INDEX ix_group_members_user_active
    ON public.group_members(user_id, group_id) WHERE status = 'active';
CREATE INDEX ix_group_members_group_status
    ON public.group_members(group_id, status, role);

CREATE TABLE public.group_join_requests (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    group_id bigint NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    source character varying(16) NOT NULL DEFAULT 'code'
        CONSTRAINT group_join_requests_source_check CHECK (source IN ('code', 'qr', 'invite', 'rejoin')),
    status character varying(16) NOT NULL DEFAULT 'pending'
        CONSTRAINT group_join_requests_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    reviewed_by integer REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    reviewed_at timestamp with time zone
);
CREATE UNIQUE INDEX ix_group_join_requests_pending
    ON public.group_join_requests(group_id, user_id) WHERE status = 'pending';
CREATE INDEX ix_group_join_requests_group_status
    ON public.group_join_requests(group_id, status, created_at DESC);

CREATE TABLE public.group_invitations (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    group_id bigint NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    inviter_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    invitee_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    status character varying(16) NOT NULL DEFAULT 'pending'
        CONSTRAINT group_invitations_status_check CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    responded_at timestamp with time zone
);
CREATE UNIQUE INDEX ix_group_invitations_pending
    ON public.group_invitations(group_id, invitee_id) WHERE status = 'pending';
CREATE INDEX ix_group_invitations_invitee
    ON public.group_invitations(invitee_id, status, created_at DESC);

CREATE TABLE public.group_announcements (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    group_id bigint NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    author_id integer REFERENCES public.users(id) ON DELETE SET NULL,
    protected_payload text NOT NULL
        CONSTRAINT group_announcements_encrypted_check CHECK (protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$'),
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    deleted_at timestamp with time zone
);
CREATE INDEX ix_group_announcements_group_live
    ON public.group_announcements(group_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;

CREATE TABLE public.group_events (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    group_id bigint NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    publisher_id integer REFERENCES public.users(id) ON DELETE SET NULL,
    title character varying(200) NOT NULL DEFAULT '',
    start_at timestamp with time zone,
    end_at timestamp with time zone,
    recurrence jsonb,
    default_reminder_minutes integer
        CONSTRAINT group_events_reminder_check CHECK (default_reminder_minutes IS NULL OR (default_reminder_minutes >= 0 AND default_reminder_minutes <= 525600)),
    audience_mode character varying(16) NOT NULL DEFAULT 'all'
        CONSTRAINT group_events_audience_mode_check CHECK (audience_mode IN ('all', 'selected')),
    protected_payload text NOT NULL
        CONSTRAINT group_events_encrypted_check CHECK (protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$' AND title = ''),
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT group_events_time_present_check CHECK (start_at IS NOT NULL OR end_at IS NOT NULL),
    CONSTRAINT group_events_time_order_check CHECK (start_at IS NULL OR end_at IS NULL OR end_at >= start_at)
);
CREATE INDEX ix_group_events_group_anchor
    ON public.group_events(group_id, (COALESCE(start_at, end_at)), id);

CREATE TABLE public.group_event_audience (
    group_event_id bigint NOT NULL REFERENCES public.group_events(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_event_id, user_id)
);
CREATE INDEX ix_group_event_audience_user ON public.group_event_audience(user_id, group_event_id);

CREATE TABLE public.group_event_reads (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    group_event_id bigint NOT NULL REFERENCES public.group_events(id) ON DELETE CASCADE,
    occurrence_date date NOT NULL,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    read_at timestamp with time zone,
    invalidated_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ix_group_event_reads_current
    ON public.group_event_reads(group_event_id, occurrence_date, user_id)
    WHERE invalidated_at IS NULL AND read_at IS NOT NULL;
CREATE INDEX ix_group_event_reads_status
    ON public.group_event_reads(group_event_id, occurrence_date, user_id);

CREATE TABLE public.group_event_nudges (
    group_event_id bigint NOT NULL REFERENCES public.group_events(id) ON DELETE CASCADE,
    occurrence_date date NOT NULL,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    reminded_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (group_event_id, occurrence_date, user_id)
);

CREATE TABLE public.group_event_reminders (
    group_event_id bigint NOT NULL REFERENCES public.group_events(id) ON DELETE CASCADE,
    occurrence_date date NOT NULL,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    reminder_minutes integer
        CONSTRAINT group_event_reminders_minutes_check CHECK (reminder_minutes IS NULL OR (reminder_minutes >= 0 AND reminder_minutes <= 525600)),
    enabled boolean NOT NULL DEFAULT true,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (group_event_id, occurrence_date, user_id)
);

CREATE TABLE public.group_event_exceptions (
    group_event_id bigint NOT NULL REFERENCES public.group_events(id) ON DELETE CASCADE,
    occurrence_date date NOT NULL,
    cancelled boolean NOT NULL DEFAULT false,
    start_at timestamp with time zone,
    end_at timestamp with time zone,
    protected_payload text,
    attachments_overridden boolean NOT NULL DEFAULT false,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (group_event_id, occurrence_date),
    CONSTRAINT group_event_exceptions_time_present_check CHECK (cancelled OR start_at IS NOT NULL OR end_at IS NOT NULL),
    CONSTRAINT group_event_exceptions_time_order_check CHECK (start_at IS NULL OR end_at IS NULL OR end_at >= start_at),
    CONSTRAINT group_event_exceptions_encrypted_check CHECK (protected_payload IS NULL OR protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$')
);

CREATE TABLE public.group_event_attachments (
    group_event_id bigint NOT NULL REFERENCES public.group_events(id) ON DELETE CASCADE,
    occurrence_date date,
    attachment_id bigint NOT NULL REFERENCES public.attachments(id) ON DELETE CASCADE,
    position integer NOT NULL DEFAULT 0,
    created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ix_group_event_attachments_series
    ON public.group_event_attachments(group_event_id, attachment_id)
    WHERE occurrence_date IS NULL;
CREATE UNIQUE INDEX ix_group_event_attachments_occurrence
    ON public.group_event_attachments(group_event_id, occurrence_date, attachment_id)
    WHERE occurrence_date IS NOT NULL;
CREATE INDEX ix_group_event_attachments_attachment
    ON public.group_event_attachments(attachment_id, group_event_id);

CREATE TABLE public.group_todos (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    group_id bigint NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    publisher_id integer REFERENCES public.users(id) ON DELETE SET NULL,
    title character varying(300) NOT NULL DEFAULT '',
    due_at timestamp with time zone NOT NULL,
    audience_mode character varying(16) NOT NULL DEFAULT 'all'
        CONSTRAINT group_todos_audience_mode_check CHECK (audience_mode IN ('all', 'selected')),
    protected_payload text NOT NULL
        CONSTRAINT group_todos_encrypted_check CHECK (protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$' AND title = ''),
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX ix_group_todos_group_due ON public.group_todos(group_id, due_at, id);

CREATE TABLE public.group_todo_audience (
    group_todo_id bigint NOT NULL REFERENCES public.group_todos(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_todo_id, user_id)
);
CREATE INDEX ix_group_todo_audience_user ON public.group_todo_audience(user_id, group_todo_id);

CREATE TABLE public.group_todo_member_states (
    group_todo_id bigint NOT NULL REFERENCES public.group_todos(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    read_at timestamp with time zone,
    read_reminded_at timestamp with time zone,
    completed boolean NOT NULL DEFAULT false,
    completed_at timestamp with time zone,
    completed_reminded_at timestamp with time zone,
    feedback_payload text,
    feedback_at timestamp with time zone,
    return_reason_payload text,
    returned_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (group_todo_id, user_id),
    CONSTRAINT group_todo_member_states_feedback_check CHECK (feedback_payload IS NULL OR feedback_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$'),
    CONSTRAINT group_todo_member_states_return_check CHECK (return_reason_payload IS NULL OR return_reason_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$')
);

CREATE TABLE public.group_notifications (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    group_id bigint REFERENCES public.groups(id) ON DELETE SET NULL,
    kind character varying(40) NOT NULL,
    reference_type character varying(32),
    reference_id character varying(80),
    dedupe_key character varying(160) NOT NULL,
    protected_payload text NOT NULL
        CONSTRAINT group_notifications_encrypted_check CHECK (protected_payload ~ '^cf1\.[A-Za-z0-9_-]{1,32}\.[A-Za-z0-9_-]+$'),
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    read_at timestamp with time zone,
    UNIQUE (user_id, dedupe_key)
);
CREATE INDEX ix_group_notifications_user_created
    ON public.group_notifications(user_id, created_at DESC, id DESC);
CREATE INDEX ix_group_notifications_unread
    ON public.group_notifications(user_id, created_at DESC) WHERE read_at IS NULL;

CREATE TABLE public.group_push_preferences (
    group_id bigint NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    push_enabled boolean NOT NULL DEFAULT true,
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    PRIMARY KEY (group_id, user_id)
);

CREATE TABLE public.push_devices (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    platform character varying(16) NOT NULL
        CONSTRAINT push_devices_platform_check CHECK (platform IN ('android', 'ios')),
    device_token character varying(256) NOT NULL,
    token_hash character varying(64) NOT NULL UNIQUE,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX ix_push_devices_user ON public.push_devices(user_id);

-- Group content attachments share the existing upload pipeline. An attachment
-- row is bound to at most one personal or group owner.
ALTER TABLE public.attachments
    ADD COLUMN IF NOT EXISTS group_todo_id bigint REFERENCES public.group_todos(id) ON DELETE CASCADE;
ALTER TABLE public.attachments DROP CONSTRAINT IF EXISTS attachments_owner_check;
ALTER TABLE public.attachments ADD CONSTRAINT attachments_owner_check
    CHECK (num_nonnulls(event_id, todo_id, group_todo_id) <= 1);
CREATE INDEX IF NOT EXISTS attachments_group_todo
    ON public.attachments(group_todo_id) WHERE group_todo_id IS NOT NULL;

COMMENT ON TABLE public.groups IS '群组主表；群名称与简介加密保存在 protected_payload，允许同名。';
COMMENT ON TABLE public.group_members IS '群成员及角色；保留 left/removed 历史行，用于恢复成员状态与识别曾被移出的成员。';
COMMENT ON TABLE public.group_event_reads IS '群日程逐次已读回执；invalidated_at 非空表示当前状态已重置，历史记录仍保留。';
COMMENT ON TABLE public.group_event_attachments IS '群日程附件关联；occurrence_date 为空表示系列默认附件，非空表示单次日程覆盖。';
COMMENT ON TABLE public.group_todo_member_states IS '群待办逐成员状态；已读重置、完成与反馈/打回按成员独立保存。';
COMMENT ON TABLE public.push_devices IS '用户已授权的 Expo 推送设备令牌；token_hash 全局唯一，同一设备切换账号时归属最新登录用户。';
