
-- Social Intelligence Center (owner 6.163): free-only Monid verification,
-- quota reservations, saved evidence, investigations and watchlists.
INSERT INTO permissions(key, description, is_financial) VALUES
 ('verify.read','Read Social Intelligence Center results and quota',false),
 ('verify.run','Run free verification checks',false),
 ('verify.people','Use restricted people search/enrichment tools',false),
 ('verify.manage','Manage verification quotas, limits and Monid key',false),
 ('verify.watch','Manage verification watchlists',false)
ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions(role_key, permission_key)
 SELECT 'super_admin', key FROM permissions WHERE key LIKE 'verify.%' ON CONFLICT DO NOTHING;
INSERT INTO role_permissions(role_key, permission_key) VALUES
 ('marketing_manager','verify.read'),('marketing_manager','verify.run'),('marketing_manager','verify.watch'),
 ('marketing_editor','verify.read'),('marketing_editor','verify.run'),
 ('ai_agent','verify.read'),('ai_agent','verify.run')
ON CONFLICT DO NOTHING;

CREATE TABLE verify_settings (
 id int PRIMARY KEY CHECK (id=1),
 config jsonb NOT NULL DEFAULT '{}'::jsonb,
 monid_key_sealed text,
 catalog_checked_at timestamptz,
 catalog_status text NOT NULL DEFAULT 'not_checked',
 provider_blocked_until timestamptz,
 provider_block_reason text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by text
);
INSERT INTO verify_settings(id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE verify_catalog (
 provider text NOT NULL,
 endpoint text NOT NULL,
 display_name text NOT NULL,
 description text NOT NULL DEFAULT '',
 platform text NOT NULL,
 grp text NOT NULL,
 limits_text text NOT NULL DEFAULT '',
 price_usd numeric NOT NULL DEFAULT 0,
 enabled boolean NOT NULL DEFAULT true,
 permanent boolean NOT NULL DEFAULT true,
 instructions_ar text NOT NULL DEFAULT '',
 input_schema jsonb,
 checked_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider, endpoint)
);

CREATE TABLE verify_runs (
 id bigserial PRIMARY KEY,
 ref text NOT NULL UNIQUE,
 idempotency_key text UNIQUE,
 cache_key text NOT NULL,
 provider text NOT NULL,
 endpoint text NOT NULL,
 platform text NOT NULL,
 grp text NOT NULL,
 operation text NOT NULL,
 input jsonb NOT NULL DEFAULT '{}'::jsonb,
 status text NOT NULL CHECK (status IN ('reserved','committed','released','cached','failed','empty','blocked')),
 quota_units int NOT NULL DEFAULT 1,
 borrowed_from text,
 urgent boolean NOT NULL DEFAULT false,
 actor_type text, actor_id text, actor_label text, channel text,
 investigation_id bigint,
 result_id bigint,
 provider_run_id text,
 provider_status int,
 error_code text,
 error_message text,
 created_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz,
 expires_at timestamptz
);
CREATE INDEX verify_runs_created_idx ON verify_runs(created_at DESC);
CREATE INDEX verify_runs_cache_idx ON verify_runs(cache_key, status, expires_at DESC);
CREATE INDEX verify_runs_platform_idx ON verify_runs(platform, created_at DESC);

CREATE TABLE verify_results (
 id bigserial PRIMARY KEY,
 ref text NOT NULL UNIQUE,
 run_id bigint REFERENCES verify_runs(id) ON DELETE SET NULL,
 provider text NOT NULL, endpoint text NOT NULL, platform text NOT NULL, grp text NOT NULL,
 title text NOT NULL DEFAULT '', summary text NOT NULL DEFAULT '',
 source_url text, payload jsonb NOT NULL DEFAULT '{}'::jsonb,
 normalized jsonb NOT NULL DEFAULT '{}'::jsonb,
 fetched_at timestamptz NOT NULL DEFAULT now(),
 created_by text
);
CREATE INDEX verify_results_created_idx ON verify_results(fetched_at DESC);
CREATE INDEX verify_results_platform_idx ON verify_results(platform, fetched_at DESC);
ALTER TABLE verify_runs ADD CONSTRAINT verify_runs_result_fk FOREIGN KEY(result_id) REFERENCES verify_results(id) ON DELETE SET NULL;

CREATE TABLE verify_investigations (
 id bigserial PRIMARY KEY, ref text NOT NULL UNIQUE, title text NOT NULL, query text NOT NULL DEFAULT '',
 kind text NOT NULL DEFAULT 'claim', status text NOT NULL DEFAULT 'open',
 verdict jsonb NOT NULL DEFAULT '{}'::jsonb, result_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
 created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE verify_runs ADD CONSTRAINT verify_runs_inv_fk FOREIGN KEY(investigation_id) REFERENCES verify_investigations(id) ON DELETE SET NULL;

CREATE TABLE verify_watchlists (
 id bigserial PRIMARY KEY, name text NOT NULL, kind text NOT NULL DEFAULT 'topic', query text NOT NULL,
 platforms jsonb NOT NULL DEFAULT '[]'::jsonb, cadence text NOT NULL DEFAULT 'daily',
 enabled boolean NOT NULL DEFAULT true, next_run_at timestamptz, last_run_at timestamptz,
 created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
