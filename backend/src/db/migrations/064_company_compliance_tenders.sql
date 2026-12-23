-- Company operations (owner 6.170): compliance & renewals register
-- («الامتثال والتشغيل») and tender opportunities («فرص المناقصات») with the
-- owner's binding MCP search instructions. Real records only; starter
-- templates in the panel prefill a form and never seed rows.
INSERT INTO permissions(key, description, is_financial) VALUES
 ('compliance.read','Read company records, licences, subscriptions and obligations',false),
 ('compliance.write','Create, edit and delete compliance and renewal records',false),
 ('tenders.read','Read tender opportunities and the owner search instructions',false),
 ('tenders.write','Create/update tender opportunities, notes and pipeline status',false),
 ('tenders.manage','Delete tender opportunities and save MCP search instructions',false)
ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions(role_key, permission_key)
 SELECT 'super_admin', key FROM permissions
  WHERE key LIKE 'compliance.%' OR key LIKE 'tenders.%'
 ON CONFLICT DO NOTHING;
-- AI agents search and record tenders, but never see company compliance
-- records (licence numbers, amounts) and cannot delete or change instructions.
INSERT INTO role_permissions(role_key, permission_key) VALUES
 ('ai_agent','tenders.read'),('ai_agent','tenders.write'),
 ('finance_manager','compliance.read'),('finance_viewer','compliance.read'),
 ('marketing_manager','tenders.read')
ON CONFLICT DO NOTHING;

CREATE TABLE compliance_items (
 id bigserial PRIMARY KEY,
 category text NOT NULL CHECK (category IN ('records','subscriptions','obligations')),
 item_type text NOT NULL DEFAULT '',
 title text NOT NULL,
 issuer text NOT NULL DEFAULT '',
 reference_number text NOT NULL DEFAULT '',
 issue_date date,
 expiry_date date,
 reminder_days int NOT NULL DEFAULT 30 CHECK (reminder_days BETWEEN 0 AND 3650),
 amount numeric(14,2),
 currency text NOT NULL DEFAULT 'SAR',
 billing_cycle text NOT NULL DEFAULT '' CHECK (billing_cycle IN ('','once','monthly','quarterly','semiannual','annual','biennial','other')),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','archived','cancelled')),
 responsible text NOT NULL DEFAULT '',
 url text NOT NULL DEFAULT '',
 document_url text NOT NULL DEFAULT '',
 notes text NOT NULL DEFAULT '',
 auto_renew boolean NOT NULL DEFAULT false,
 created_by text, updated_by text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX compliance_items_category_idx ON compliance_items(category, expiry_date);
CREATE INDEX compliance_items_expiry_idx ON compliance_items(expiry_date) WHERE status IN ('active','pending');

CREATE TABLE tender_opportunities (
 id bigserial PRIMARY KEY,
 title text NOT NULL,
 entity text NOT NULL DEFAULT '',
 source text NOT NULL DEFAULT '',
 external_ref text NOT NULL DEFAULT '',
 source_url text NOT NULL DEFAULT '',
 dedupe_key text UNIQUE,
 tender_type text NOT NULL DEFAULT 'competition' CHECK (tender_type IN ('competition','direct_purchase','other')),
 activity text NOT NULL DEFAULT '',
 region text NOT NULL DEFAULT '',
 description text NOT NULL DEFAULT '',
 scope text NOT NULL DEFAULT '',
 requirements jsonb NOT NULL DEFAULT '[]'::jsonb,
 documents jsonb NOT NULL DEFAULT '[]'::jsonb,
 eligibility text NOT NULL DEFAULT '',
 published_at timestamptz,
 questions_deadline timestamptz,
 submission_deadline timestamptz,
 opening_at timestamptz,
 document_price numeric(14,2),
 estimated_value numeric(16,2),
 currency text NOT NULL DEFAULT 'SAR',
 fit_score int CHECK (fit_score IS NULL OR fit_score BETWEEN 0 AND 100),
 score_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
 risks jsonb NOT NULL DEFAULT '[]'::jsonb,
 next_step text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','interested','preparing','submitted','won','lost','excluded','expired')),
 created_by text, updated_by text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tender_opportunities_status_idx ON tender_opportunities(status, submission_deadline);
CREATE INDEX tender_opportunities_deadline_idx ON tender_opportunities(submission_deadline);
CREATE INDEX tender_opportunities_score_idx ON tender_opportunities(fit_score DESC NULLS LAST);

CREATE TABLE tender_notes (
 id bigserial PRIMARY KEY,
 tender_id bigint NOT NULL REFERENCES tender_opportunities(id) ON DELETE CASCADE,
 body text NOT NULL,
 author text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tender_notes_tender_idx ON tender_notes(tender_id, created_at DESC);

CREATE TABLE tender_settings (
 id int PRIMARY KEY CHECK (id=1),
 instructions text NOT NULL DEFAULT '',
 include_keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
 exclude_keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
 activities jsonb NOT NULL DEFAULT '[]'::jsonb,
 regions jsonb NOT NULL DEFAULT '[]'::jsonb,
 sources jsonb NOT NULL DEFAULT '[]'::jsonb,
 min_estimated_value numeric(16,2),
 max_estimated_value numeric(16,2),
 min_days_to_deadline int CHECK (min_days_to_deadline IS NULL OR min_days_to_deadline BETWEEN 0 AND 3650),
 scoring_guidance text NOT NULL DEFAULT '',
 exclusions text NOT NULL DEFAULT '',
 required_output_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by text
);
INSERT INTO tender_settings(id) VALUES (1) ON CONFLICT DO NOTHING;
