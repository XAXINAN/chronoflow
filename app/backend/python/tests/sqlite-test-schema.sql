BEGIN TRANSACTION;
CREATE TABLE admin_accounts (
	id INTEGER NOT NULL, 
	username VARCHAR(80) NOT NULL, 
	password_hash VARCHAR(256) NOT NULL, 
	role VARCHAR(20) NOT NULL, 
	disabled BOOLEAN NOT NULL, tenant_id INTEGER, 
	PRIMARY KEY (id)
);
CREATE TABLE admin_audits (
	id INTEGER NOT NULL, 
	admin_id INTEGER NOT NULL, 
	method VARCHAR(10) NOT NULL, 
	path VARCHAR(250) NOT NULL, 
	status INTEGER NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(admin_id) REFERENCES admin_accounts (id)
);
CREATE TABLE agent_tool_call_audits (
	id INTEGER NOT NULL, 
	call_id VARCHAR(80) NOT NULL, 
	user_id INTEGER NOT NULL, 
	conversation_id INTEGER, 
	tool_name VARCHAR(160) NOT NULL, 
	status VARCHAR(24) NOT NULL, 
	arguments JSON NOT NULL, 
	result_summary TEXT, 
	error_message TEXT, 
	started_at DATETIME NOT NULL, 
	completed_at DATETIME, 
	duration_ms INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(conversation_id) REFERENCES chat_conversations (id) ON DELETE SET NULL, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE TABLE audit_logs (
	id INTEGER NOT NULL, 
	actor_admin_id INTEGER, 
	actor_kind VARCHAR(20) NOT NULL, 
	tenant_id INTEGER, 
	action VARCHAR(80) NOT NULL, 
	target_type VARCHAR(40) NOT NULL, 
	target_id VARCHAR(80), 
	result VARCHAR(16) NOT NULL, 
	reason VARCHAR(500), 
	detail JSON, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(actor_admin_id) REFERENCES admin_accounts (id) ON DELETE SET NULL, 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id) ON DELETE SET NULL
);
CREATE TABLE avatar_object_cleanups (
	id INTEGER NOT NULL, 
	object_key VARCHAR(512) NOT NULL, 
	attempts INTEGER DEFAULT '0' NOT NULL, 
	next_attempt_at DATETIME NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (object_key)
);
CREATE TABLE avatar_upload_intents (
	id VARCHAR(36) NOT NULL, 
	user_id INTEGER NOT NULL, 
	object_key VARCHAR(512) NOT NULL, 
	expected_size INTEGER NOT NULL, 
	expires_at DATETIME NOT NULL, 
	completed_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	UNIQUE (object_key)
);
CREATE TABLE chat_conversations (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	title VARCHAR(120) NOT NULL, 
	memory_summary TEXT, 
	compacted_message_count INTEGER NOT NULL, 
	context_tokens INTEGER NOT NULL, 
	last_compacted_at DATETIME, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE TABLE chat_messages (
	id INTEGER NOT NULL, 
	conversation_id INTEGER NOT NULL, 
	role VARCHAR(16) NOT NULL, 
	content TEXT NOT NULL, 
	metadata JSON NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(conversation_id) REFERENCES chat_conversations (id)
);
CREATE TABLE email_bindings (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	email VARCHAR(320) NOT NULL, 
	verified_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE TABLE events (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	start_at VARCHAR(64) NOT NULL, 
	notes TEXT, 
	place_name VARCHAR(200), 
	address VARCHAR(500), 
	latitude FLOAT, 
	longitude FLOAT, 
	recurrence TEXT, 
	reminder_minutes INTEGER, 
	skipped_dates TEXT NOT NULL, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE TABLE join_requests (
	id INTEGER NOT NULL, 
	tenant_id INTEGER NOT NULL, 
	person_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	status VARCHAR(16) DEFAULT 'pending' NOT NULL, 
	reviewed_by_admin_id INTEGER, 
	reviewed_by_person_id INTEGER, 
	reviewed_at DATETIME, 
	decision_note VARCHAR(200), 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_join_requests_status CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id) ON DELETE CASCADE, 
	FOREIGN KEY(person_id) REFERENCES tenant_persons (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(reviewed_by_admin_id) REFERENCES admin_accounts (id) ON DELETE SET NULL, 
	FOREIGN KEY(reviewed_by_person_id) REFERENCES tenant_persons (id) ON DELETE SET NULL
);
CREATE TABLE memberships (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	tenant_id INTEGER NOT NULL, 
	role VARCHAR(20) DEFAULT 'member' NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_memberships_user_tenant UNIQUE (user_id, tenant_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id) ON DELETE CASCADE
);
CREATE TABLE organization_memberships (
	id INTEGER NOT NULL, 
	tenant_id INTEGER NOT NULL, 
	organization_id INTEGER NOT NULL, 
	person_id INTEGER NOT NULL, 
	role VARCHAR(20) DEFAULT 'member' NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_organization_memberships_org_person UNIQUE (organization_id, person_id), 
	CONSTRAINT ck_organization_memberships_role CHECK (role IN ('member', 'manager')), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id) ON DELETE CASCADE, 
	FOREIGN KEY(organization_id) REFERENCES organizations (id) ON DELETE CASCADE, 
	FOREIGN KEY(person_id) REFERENCES tenant_persons (id) ON DELETE CASCADE
);
CREATE TABLE organizations (
	id INTEGER NOT NULL, 
	tenant_id INTEGER NOT NULL, 
	parent_id INTEGER, 
	name VARCHAR(80) NOT NULL, 
	disabled BOOLEAN DEFAULT 0 NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id) ON DELETE CASCADE, 
	FOREIGN KEY(parent_id) REFERENCES organizations (id) ON DELETE RESTRICT
);
CREATE TABLE real_name_verifications (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	certify_id VARCHAR(128), 
	encrypted_name TEXT, 
	encrypted_id_number TEXT, 
	id_fingerprint VARCHAR(64), 
	verified BOOLEAN NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	UNIQUE (certify_id), 
	UNIQUE (id_fingerprint)
);
CREATE TABLE revoked_user_tokens (
	token_hash VARCHAR(64) NOT NULL, 
	expires_at DATETIME NOT NULL, 
	PRIMARY KEY (token_hash)
);
CREATE TABLE tenant_person_roles (
	id INTEGER NOT NULL, 
	tenant_id INTEGER NOT NULL, 
	person_id INTEGER NOT NULL, 
	role VARCHAR(20) NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_tenant_person_roles_tenant_person_role UNIQUE (tenant_id, person_id, role), 
	CONSTRAINT ck_tenant_person_roles_role CHECK (role IN ('tenant_admin')), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id) ON DELETE CASCADE, 
	FOREIGN KEY(person_id) REFERENCES tenant_persons (id) ON DELETE CASCADE
);
CREATE TABLE tenant_persons (
	id INTEGER NOT NULL, 
	tenant_id INTEGER NOT NULL, 
	personnel_number VARCHAR(40) NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	user_id INTEGER, 
	disabled BOOLEAN DEFAULT 0 NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tenant_id) REFERENCES tenants (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);
CREATE TABLE tenants (
	id INTEGER NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	slug VARCHAR(40) NOT NULL, 
	disabled BOOLEAN DEFAULT 0 NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, code VARCHAR(20), is_legacy BOOLEAN DEFAULT 0 NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE todos (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	title VARCHAR(300) NOT NULL, 
	completed BOOLEAN NOT NULL, 
	created_at DATETIME NOT NULL, due_at VARCHAR(64), place_name VARCHAR(200), latitude FLOAT, longitude FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);
CREATE TABLE users (
	id INTEGER NOT NULL, 
	phone VARCHAR(32) NOT NULL, 
	disabled BOOLEAN NOT NULL, 
	age_confirmed_at DATETIME, 
	legal_policy_version VARCHAR(32), 
	legal_policy_accepted_at DATETIME, 
	created_at DATETIME NOT NULL, nickname VARCHAR(40), nickname_updated_at DATETIME, avatar_key VARCHAR(512), 
	PRIMARY KEY (id)
);
CREATE TABLE verification_challenges (
	subject_key VARCHAR(64) NOT NULL, 
	code_hash VARCHAR(64) NOT NULL, 
	expires_at DATETIME NOT NULL, 
	attempts INTEGER NOT NULL, 
	PRIMARY KEY (subject_key)
);
CREATE TABLE verification_sends (
	id INTEGER NOT NULL, 
	subject_key VARCHAR(64) NOT NULL, 
	ip_key VARCHAR(64) NOT NULL, 
	sent_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE UNIQUE INDEX ix_admin_accounts_username ON admin_accounts (username);
CREATE UNIQUE INDEX ix_users_phone ON users (phone);
CREATE INDEX ix_verification_sends_ip_key ON verification_sends (ip_key);
CREATE INDEX ix_verification_sends_sent_at ON verification_sends (sent_at);
CREATE INDEX ix_verification_sends_subject_key ON verification_sends (subject_key);
CREATE INDEX ix_admin_audits_admin_id ON admin_audits (admin_id);
CREATE INDEX ix_chat_conversations_updated_at ON chat_conversations (updated_at);
CREATE INDEX ix_chat_conversations_user_id ON chat_conversations (user_id);
CREATE UNIQUE INDEX ix_email_bindings_email ON email_bindings (email);
CREATE UNIQUE INDEX ix_email_bindings_user_id ON email_bindings (user_id);
CREATE INDEX ix_events_start_at ON events (start_at);
CREATE INDEX ix_events_user_id ON events (user_id);
CREATE UNIQUE INDEX ix_real_name_verifications_user_id ON real_name_verifications (user_id);
CREATE INDEX ix_todos_user_id ON todos (user_id);
CREATE UNIQUE INDEX ix_agent_tool_call_audits_call_id ON agent_tool_call_audits (call_id);
CREATE INDEX ix_agent_tool_call_audits_conversation_id ON agent_tool_call_audits (conversation_id);
CREATE INDEX ix_agent_tool_call_audits_user_id ON agent_tool_call_audits (user_id);
CREATE INDEX ix_chat_messages_conversation_id ON chat_messages (conversation_id);
CREATE INDEX ix_revoked_user_tokens_expires_at ON revoked_user_tokens (expires_at);
CREATE INDEX ix_avatar_upload_intents_user_id ON avatar_upload_intents (user_id);
CREATE INDEX ix_avatar_upload_intents_expires_at ON avatar_upload_intents (expires_at);
CREATE INDEX ix_avatar_object_cleanups_next_attempt_at ON avatar_object_cleanups (next_attempt_at);
CREATE INDEX ix_todos_due_at ON todos (due_at);
CREATE UNIQUE INDEX ix_tenants_name ON tenants (name);
CREATE UNIQUE INDEX ix_tenants_slug ON tenants (slug);
CREATE INDEX ix_memberships_user_id ON memberships (user_id);
CREATE INDEX ix_memberships_tenant_id ON memberships (tenant_id);
CREATE INDEX ix_admin_accounts_tenant_id ON admin_accounts (tenant_id);
CREATE UNIQUE INDEX ix_tenants_code ON tenants (code);
CREATE INDEX ix_organizations_tenant_id ON organizations (tenant_id);
CREATE INDEX ix_organizations_parent_id ON organizations (parent_id);
CREATE INDEX ix_tenant_persons_tenant_id ON tenant_persons (tenant_id);
CREATE INDEX ix_tenant_persons_personnel_number ON tenant_persons (personnel_number);
CREATE INDEX ix_tenant_persons_user_id ON tenant_persons (user_id);
CREATE UNIQUE INDEX uq_tenant_persons_tenant_number ON tenant_persons (tenant_id, personnel_number);
CREATE UNIQUE INDEX uq_tenant_persons_tenant_user ON tenant_persons (tenant_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX ix_organization_memberships_tenant_id ON organization_memberships (tenant_id);
CREATE INDEX ix_organization_memberships_organization_id ON organization_memberships (organization_id);
CREATE INDEX ix_organization_memberships_person_id ON organization_memberships (person_id);
CREATE INDEX ix_tenant_person_roles_tenant_id ON tenant_person_roles (tenant_id);
CREATE INDEX ix_tenant_person_roles_person_id ON tenant_person_roles (person_id);
CREATE INDEX ix_join_requests_tenant_id ON join_requests (tenant_id);
CREATE INDEX ix_join_requests_person_id ON join_requests (person_id);
CREATE INDEX ix_join_requests_user_id ON join_requests (user_id);
CREATE INDEX ix_join_requests_created_at ON join_requests (created_at);
CREATE UNIQUE INDEX uq_join_requests_pending_person ON join_requests (person_id) WHERE status = 'pending';
CREATE UNIQUE INDEX uq_join_requests_pending_user_tenant ON join_requests (tenant_id, user_id) WHERE status = 'pending';
CREATE INDEX ix_audit_logs_actor_admin_id ON audit_logs (actor_admin_id);
CREATE INDEX ix_audit_logs_tenant_id ON audit_logs (tenant_id);
CREATE INDEX ix_audit_logs_action ON audit_logs (action);
CREATE INDEX ix_audit_logs_created_at ON audit_logs (created_at);
COMMIT;
