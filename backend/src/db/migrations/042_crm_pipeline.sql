-- CRM pipeline upgrade: proposal and negotiation stages, referral and event
-- sources, next step, lost reason, expected value, first response and stage
-- change timestamps, opportunity value, and per-lead reminders. Additive only.

ALTER TABLE hub_leads DROP CONSTRAINT IF EXISTS hub_leads_status_check;
ALTER TABLE hub_leads ADD CONSTRAINT hub_leads_status_check
  CHECK (status IN ('new','contacted','qualified','proposal','negotiation','unqualified','converted','lost','spam'));
ALTER TABLE hub_leads DROP CONSTRAINT IF EXISTS hub_leads_source_check;
ALTER TABLE hub_leads ADD CONSTRAINT hub_leads_source_check
  CHECK (source IN ('form','whatsapp','phone','email','manual','referral','event'));

ALTER TABLE hub_leads
  ADD COLUMN IF NOT EXISTS next_step         TEXT,
  ADD COLUMN IF NOT EXISTS lost_reason       TEXT,
  ADD COLUMN IF NOT EXISTS expected_value    NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stage_changed_at  TIMESTAMPTZ;
UPDATE hub_leads SET stage_changed_at = updated_at WHERE stage_changed_at IS NULL;

ALTER TABLE opportunities
  ADD COLUMN IF NOT EXISTS value NUMERIC(14,2);

CREATE TABLE IF NOT EXISTS lead_reminders (
  id          BIGSERIAL PRIMARY KEY,
  lead_id     BIGINT NOT NULL REFERENCES hub_leads(id),
  due_at      TIMESTAMPTZ NOT NULL,
  body        TEXT,
  done_at     TIMESTAMPTZ,
  notified_at TIMESTAMPTZ,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lead_reminders_due ON lead_reminders(due_at)
  WHERE done_at IS NULL AND notified_at IS NULL;
CREATE INDEX IF NOT EXISTS lead_reminders_lead ON lead_reminders(lead_id, due_at);

-- due-reminder notice (lead.reminder), mirroring lead.stale: email + in-app, assignee too
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('lead.reminder', 'email',  ARRAY['super_admin','sales_agent']),
  ('lead.reminder', 'in_app', ARRAY['super_admin','marketing_manager','sales_agent'])
ON CONFLICT (event_type, channel) DO NOTHING;
UPDATE notification_rules r SET emails = o.emails FROM notification_rules o
  WHERE r.event_type='lead.reminder' AND r.channel='email' AND o.event_type='lead.stale' AND o.channel='email' AND cardinality(o.emails) > 0;
UPDATE notification_rules SET to_assigned = true WHERE event_type = 'lead.reminder';
