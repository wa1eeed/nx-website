-- NX Business Hub — core platform (Spec §31, §35, §53, §56, §57 Core/Infrastructure).
-- Legacy NX Partners tables are untouched (D-06): partners map to users later (DATA_MIGRATION_PLAN.md).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id                 BIGSERIAL PRIMARY KEY,
  email              TEXT NOT NULL,
  password_hash      TEXT,
  full_name          TEXT NOT NULL,
  phone              TEXT,
  lang               TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en')),
  status             TEXT NOT NULL DEFAULT 'active'
                     CHECK (status IN ('pending_verification','pending_approval','active','suspended','rejected','closed')),
  is_system          BOOLEAN NOT NULL DEFAULT false,      -- service identities (e.g. the MCP agent)
  email_verified_at  TIMESTAMPTZ,
  legacy_partner_id  INT UNIQUE REFERENCES partners(id),  -- set by the legacy migration only
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_uniq ON users (lower(email));

CREATE TABLE roles (
  key          TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  description  TEXT,
  is_system    BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE permissions (
  key          TEXT PRIMARY KEY,
  description  TEXT NOT NULL,
  is_financial BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE role_permissions (
  role_key        TEXT NOT NULL REFERENCES roles(key) ON DELETE CASCADE,
  permission_key  TEXT NOT NULL REFERENCES permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role_key, permission_key)
);

CREATE TABLE user_roles (
  user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_key  TEXT NOT NULL REFERENCES roles(key),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_key)
);

-- Opaque sessions; only the SHA-256 of the token is stored.
CREATE TABLE user_sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope       TEXT NOT NULL CHECK (scope IN ('admin','affiliate','customer')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL,
  ip_hash     TEXT,
  ua          TEXT
);
CREATE INDEX user_sessions_user ON user_sessions(user_id);

-- Machine credentials (MCP clients, integrations). Effective permissions =
-- the owning user's permissions ∩ scopes (D-10).
CREATE TABLE api_tokens (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  token_hash    TEXT NOT NULL UNIQUE,
  scopes        TEXT[] NOT NULL DEFAULT '{}',
  rate_per_min  INT NOT NULL DEFAULT 120,
  last_used_at  TIMESTAMPTZ,
  expires_at    TIMESTAMPTZ,
  revoked_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Replay protection for create-type operations from MCP/API (Spec §22 idempotency).
CREATE TABLE idempotency_keys (
  key         TEXT NOT NULL,
  actor_key   TEXT NOT NULL,
  operation   TEXT NOT NULL,
  response    JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_key, operation, key)
);

-- Append-only audit trail (Spec §22, §56, §61 I6).
CREATE TABLE audit_logs (
  id           BIGSERIAL PRIMARY KEY,
  at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_type   TEXT NOT NULL CHECK (actor_type IN ('user','api_token','system','public')),
  actor_id     TEXT,
  actor_label  TEXT,
  channel      TEXT NOT NULL DEFAULT 'api',      -- admin | mcp | api | system | public
  action       TEXT NOT NULL,
  entity_type  TEXT,
  entity_id    TEXT,
  before       JSONB,
  after        JSONB,
  meta         JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX audit_logs_entity ON audit_logs(entity_type, entity_id, at DESC);
CREATE INDEX audit_logs_at ON audit_logs(at DESC);

CREATE FUNCTION hub_forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

-- Transactional outbox for domain events (Spec §53, D-08).
CREATE TABLE domain_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type             TEXT NOT NULL,
  version          INT NOT NULL DEFAULT 1,
  aggregate_type   TEXT,
  aggregate_id     TEXT,
  payload          JSONB NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key  TEXT UNIQUE,
  occurred_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed')),
  attempts         INT NOT NULL DEFAULT 0,
  next_attempt_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error       TEXT,
  processed_at     TIMESTAMPTZ
);
CREATE INDEX domain_events_due ON domain_events(next_attempt_at) WHERE status = 'pending';
CREATE INDEX domain_events_type ON domain_events(type, occurred_at DESC);

-- Per-handler delivery log: a handler that already succeeded for an event never runs again.
CREATE TABLE event_handler_runs (
  event_id    UUID NOT NULL REFERENCES domain_events(id) ON DELETE CASCADE,
  handler     TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('done','failed')),
  attempts    INT NOT NULL DEFAULT 1,
  last_error  TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, handler)
);

-- ---- Seed: permissions and roles (Spec §22, §35, §52, §56; SECURITY_AND_PERMISSIONS.md) ----
INSERT INTO permissions(key, description, is_financial) VALUES
  ('landing.read',        'Read landing pages, revisions, quality reports', false),
  ('landing.write',       'Create and edit landing page drafts', false),
  ('landing.publish',     'Publish, schedule, unpublish, archive, roll back live pages', false),
  ('hub.manage',          'Edit the landing hub, categories, featured campaigns', false),
  ('campaigns.read',      'Read campaigns', false),
  ('campaigns.write',     'Create and edit campaigns', false),
  ('knowledge.read',      'Read the approved marketing knowledge base', false),
  ('knowledge.write',     'Add or edit knowledge entries (status needs_confirmation)', false),
  ('knowledge.approve',   'Approve knowledge entries as verified facts', false),
  ('media.write',         'Upload and register media assets', false),
  ('tracking.read',       'Read tracking links and analytics', false),
  ('tracking.write',      'Create and edit tracking and short links', false),
  ('forms.read',          'Read forms', false),
  ('forms.write',         'Create and edit forms', false),
  ('leads.read',          'Read leads (contains personal data)', false),
  ('leads.write',         'Update, assign and annotate leads', false),
  ('customers.read',      'Read customers and opportunities', false),
  ('customers.write',     'Create and edit customers and opportunities', false),
  ('affiliates.read',     'Read affiliates and applications', false),
  ('affiliates.manage',   'Approve, suspend, reactivate affiliates; eligibility', false),
  ('referrals.read',      'Read referrals', false),
  ('referrals.manage',    'Resolve referral disputes and statuses', false),
  ('payments.read',       'Read payment records', true),
  ('payments.record',     'Record payment drafts', true),
  ('payments.confirm',    'Confirm / verify / refund payments', true),
  ('commissions.read',    'Read commissions and ledgers', true),
  ('commissions.manage',  'Edit commission rules', true),
  ('commissions.approve', 'Approve or reverse commissions', true),
  ('commissions.pay',     'Record commission payouts', true),
  ('notifications.manage','Edit notification rules and templates', false),
  ('analytics.read',      'Read analytics', false),
  ('integrations.manage', 'Manage webhooks and integrations', false),
  ('settings.manage',     'Change program and system settings', false),
  ('users.manage',        'Manage users, roles and API tokens', false),
  ('audit.read',          'Read audit logs', false);

INSERT INTO roles(key, name, description) VALUES
  ('super_admin',       'Super admin',        'Everything'),
  ('marketing_manager', 'Marketing manager',  'Campaigns, landing pages incl. publishing, hub, tracking, forms'),
  ('marketing_editor',  'Marketing editor',   'Drafts only; cannot publish'),
  ('sales_agent',       'Sales agent',        'Leads, customers, opportunities'),
  ('finance_manager',   'Finance manager',    'Payments and commissions'),
  ('finance_viewer',    'Finance viewer',     'Read-only finance'),
  ('ai_agent',          'AI agent (MCP)',     'Default MCP identity: drafts, analysis, read-only finance; no publishing unless granted'),
  ('affiliate',         'Affiliate',          'Affiliate portal only (own data)'),
  ('customer',          'Customer',           'Future customer portal');

INSERT INTO role_permissions(role_key, permission_key) SELECT 'super_admin', key FROM permissions;
INSERT INTO role_permissions(role_key, permission_key) SELECT 'marketing_manager', unnest(ARRAY[
  'landing.read','landing.write','landing.publish','hub.manage','campaigns.read','campaigns.write',
  'knowledge.read','knowledge.write','knowledge.approve','media.write','tracking.read','tracking.write',
  'forms.read','forms.write','leads.read','analytics.read','affiliates.read','referrals.read']);
INSERT INTO role_permissions(role_key, permission_key) SELECT 'marketing_editor', unnest(ARRAY[
  'landing.read','landing.write','campaigns.read','campaigns.write','knowledge.read','knowledge.write',
  'media.write','tracking.read','tracking.write','forms.read','forms.write','analytics.read']);
INSERT INTO role_permissions(role_key, permission_key) SELECT 'sales_agent', unnest(ARRAY[
  'leads.read','leads.write','customers.read','customers.write','referrals.read','forms.read','analytics.read']);
INSERT INTO role_permissions(role_key, permission_key) SELECT 'finance_manager', unnest(ARRAY[
  'payments.read','payments.record','payments.confirm','commissions.read','commissions.manage',
  'commissions.approve','commissions.pay','referrals.read','referrals.manage','affiliates.read','analytics.read']);
INSERT INTO role_permissions(role_key, permission_key) SELECT 'finance_viewer', unnest(ARRAY[
  'payments.read','commissions.read','analytics.read']);
INSERT INTO role_permissions(role_key, permission_key) SELECT 'ai_agent', unnest(ARRAY[
  'landing.read','landing.write','campaigns.read','campaigns.write','knowledge.read','knowledge.write',
  'media.write','tracking.read','tracking.write','forms.read','forms.write','leads.read','customers.read',
  'affiliates.read','referrals.read','payments.read','commissions.read','analytics.read']);
