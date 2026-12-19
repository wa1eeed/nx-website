-- Lead email replies (owner 2026-12-19): a reply to an email-center message sent from the lead
-- page must land on the lead even when the lead has no form request to attach it to. Replies that
-- match a request keep living in request_messages; these live beside them and both are merged in
-- the lead/customer correspondence view.
CREATE TABLE IF NOT EXISTS lead_messages (
  id           BIGSERIAL PRIMARY KEY,
  lead_id      BIGINT NOT NULL REFERENCES hub_leads(id),
  direction    TEXT NOT NULL DEFAULT 'in' CHECK (direction IN ('in')),
  from_addr    TEXT,
  to_addr      TEXT,
  subject      TEXT,
  body_text    TEXT,
  provider_id  TEXT,
  status       TEXT NOT NULL DEFAULT 'received',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lead_messages_provider_in
  ON lead_messages(provider_id) WHERE provider_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS lead_messages_lead ON lead_messages(lead_id, created_at DESC);
ALTER TABLE email_events ADD COLUMN IF NOT EXISTS lead_id BIGINT REFERENCES hub_leads(id) ON DELETE SET NULL;

-- reply + delivery-problem notices for lead emails, mirroring request.reply / request.email_problem
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('lead.reply', 'email',  ARRAY['super_admin','sales_agent']),
  ('lead.reply', 'in_app', ARRAY['super_admin','marketing_manager','sales_agent']),
  ('lead.email_problem', 'email',  ARRAY['super_admin']),
  ('lead.email_problem', 'in_app', ARRAY['super_admin','sales_agent'])
ON CONFLICT (event_type, channel) DO NOTHING;
UPDATE notification_rules r SET emails = o.emails FROM notification_rules o
  WHERE r.event_type IN ('lead.reply','lead.email_problem') AND r.channel='email'
    AND o.event_type='lead.stale' AND o.channel='email' AND cardinality(o.emails) > 0;
UPDATE notification_rules SET to_assigned = true WHERE event_type IN ('lead.reply','lead.email_problem');
