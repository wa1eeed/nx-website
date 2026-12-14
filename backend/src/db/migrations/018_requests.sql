-- Requests inbox (owner 6.49, 2026-12-14). Every valid form submission, from any form (site
-- "start your project", contact page, landing page forms), is a request of its own, even when the
-- customer is already known (it still joins that customer's lead). A request has its own reference,
-- status, assignee, internal notes and an email conversation with the customer (Resend).

ALTER TABLE form_submissions
  ADD COLUMN IF NOT EXISTS ref_code     TEXT,
  ADD COLUMN IF NOT EXISTS status       TEXT NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS source_path  TEXT,
  ADD COLUMN IF NOT EXISTS assigned_to  BIGINT REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS duplicate    BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at   TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE form_submissions DROP CONSTRAINT IF EXISTS form_submissions_status_check;
ALTER TABLE form_submissions ADD CONSTRAINT form_submissions_status_check
  CHECK (status IN ('new','in_progress','replied','waiting','done','closed','spam'));
COMMENT ON COLUMN form_submissions.status IS 'Request status: new, in_progress, replied (we answered), waiting (on the customer), done, closed (no deal / not relevant), spam';
COMMENT ON COLUMN form_submissions.source_path IS 'Site path the form was sent from (page the customer was on)';
COMMENT ON COLUMN form_submissions.duplicate IS 'The customer already had an open lead: this request was joined to it';

-- references for existing rows (NX-R-XXXXXX), spam keeps its own status
UPDATE form_submissions SET status='spam' WHERE is_spam AND status <> 'spam';
UPDATE form_submissions SET ref_code = 'NX-R-' || upper(substr(md5(id::text || clock_timestamp()::text), 1, 6)) WHERE ref_code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS form_submissions_ref ON form_submissions(ref_code);
CREATE INDEX IF NOT EXISTS form_submissions_status ON form_submissions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS form_submissions_lead ON form_submissions(lead_id);

-- timeline of a request: notes, status changes, assignment, emails, CRM push (append-only)
CREATE TABLE IF NOT EXISTS request_events (
  id            BIGSERIAL PRIMARY KEY,
  submission_id BIGINT NOT NULL REFERENCES form_submissions(id),
  at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_label   TEXT,
  kind          TEXT NOT NULL CHECK (kind IN ('received','note','status','assign','email_out','email_in','crm')),
  body          TEXT,
  data          JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS request_events_sub ON request_events(submission_id, at);
DROP TRIGGER IF EXISTS request_events_append_only ON request_events;
CREATE TRIGGER request_events_append_only BEFORE UPDATE OR DELETE ON request_events
  FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

-- the email conversation with the customer
CREATE TABLE IF NOT EXISTS request_messages (
  id            BIGSERIAL PRIMARY KEY,
  submission_id BIGINT NOT NULL REFERENCES form_submissions(id),
  direction     TEXT NOT NULL CHECK (direction IN ('out','in')),
  from_addr     TEXT,
  to_addr       TEXT,
  subject       TEXT,
  body_text     TEXT,
  provider_id   TEXT,
  status        TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','failed','received')),
  error         TEXT,
  sent_by       TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS request_messages_sub ON request_messages(submission_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS request_messages_provider ON request_messages(provider_id) WHERE provider_id IS NOT NULL AND direction = 'in';

-- notifications: one per request (new or known customer), replacing the per-lead notice for forms
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('request.received', 'email',  ARRAY['super_admin','sales_agent']),
  ('request.received', 'in_app', ARRAY['super_admin','marketing_manager','sales_agent'])
ON CONFLICT (event_type, channel) DO NOTHING;
-- carry over any extra addresses the owner set on the old lead email rule
UPDATE notification_rules r SET emails = o.emails FROM notification_rules o
  WHERE r.event_type='request.received' AND r.channel='email' AND o.event_type='lead.created' AND o.channel='email' AND cardinality(o.emails) > 0;
-- lead.created stays available (manual leads) but no longer doubles the form notice
UPDATE notification_rules SET active = false WHERE event_type = 'lead.created';
