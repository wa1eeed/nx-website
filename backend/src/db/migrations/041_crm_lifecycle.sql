-- CRM lifecycle refinement (owner 6.90, 2026-12-19): requests, leads and customers get
-- next-follow-up dates, lead priority and merging, customer status/notes, and soft
-- deletion with a trash view for all three. Additive only.

ALTER TABLE form_submissions
  ADD COLUMN IF NOT EXISTS next_follow_up_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by        TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason     TEXT;
CREATE INDEX IF NOT EXISTS form_submissions_followup ON form_submissions(next_follow_up_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS form_submissions_deleted ON form_submissions(deleted_at) WHERE deleted_at IS NOT NULL;

ALTER TABLE request_events DROP CONSTRAINT IF EXISTS request_events_kind_check;
ALTER TABLE request_events ADD CONSTRAINT request_events_kind_check
  CHECK (kind IN ('received','note','status','assign','email_out','email_in','crm','email_event','reminder','follow_up','delete','restore'));

ALTER TABLE hub_leads
  ADD COLUMN IF NOT EXISTS priority          TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS next_follow_up_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS merged_into_id    BIGINT REFERENCES hub_leads(id),
  ADD COLUMN IF NOT EXISTS deleted_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by        TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason     TEXT;
ALTER TABLE hub_leads DROP CONSTRAINT IF EXISTS hub_leads_priority_check;
ALTER TABLE hub_leads ADD CONSTRAINT hub_leads_priority_check CHECK (priority IN ('high','normal','low'));
CREATE INDEX IF NOT EXISTS hub_leads_followup ON hub_leads(next_follow_up_at) WHERE deleted_at IS NULL AND merged_into_id IS NULL;
CREATE INDEX IF NOT EXISTS hub_leads_deleted ON hub_leads(deleted_at) WHERE deleted_at IS NOT NULL;

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS status        TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS notes         TEXT,
  ADD COLUMN IF NOT EXISTS updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS deleted_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by    TEXT,
  ADD COLUMN IF NOT EXISTS delete_reason TEXT;
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_status_check;
ALTER TABLE customers ADD CONSTRAINT customers_status_check CHECK (status IN ('active','inactive','blocked'));
CREATE INDEX IF NOT EXISTS customers_deleted ON customers(deleted_at) WHERE deleted_at IS NOT NULL;

-- stale-lead reminder (lead.stale), mirroring request.stale: email + in-app, assignee too
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('lead.stale', 'email',  ARRAY['super_admin','sales_agent']),
  ('lead.stale', 'in_app', ARRAY['super_admin','marketing_manager','sales_agent'])
ON CONFLICT (event_type, channel) DO NOTHING;
UPDATE notification_rules r SET emails = o.emails FROM notification_rules o
  WHERE r.event_type='lead.stale' AND r.channel='email' AND o.event_type='request.stale' AND o.channel='email' AND cardinality(o.emails) > 0;
UPDATE notification_rules SET to_assigned = true WHERE event_type = 'lead.stale';

-- The external CRM copy is removed entirely (owner 6.90): drop its stored
-- configuration, tokens included. Historical copies outside the platform are
-- untouched and no longer synced in either direction.
DELETE FROM settings WHERE key = 'zoho';
