-- Every Resend webhook event (owner 6.52: the webhook sends all events). Customer emails sent from a
-- request get their delivery story (sent, delivered, opened, clicked, bounced, complained, delayed,
-- failed, suppressed) on the message and in the request timeline; every event is logged once
-- (svix id) in email_events, including team notices, for troubleshooting in /admin → البريد.
CREATE TABLE IF NOT EXISTS email_events (
  id             BIGSERIAL PRIMARY KEY,
  svix_id        TEXT UNIQUE,
  type           TEXT NOT NULL,
  email_id       TEXT,
  recipient      TEXT,
  subject        TEXT,
  submission_id  BIGINT REFERENCES form_submissions(id) ON DELETE SET NULL,
  message_id     BIGINT REFERENCES request_messages(id) ON DELETE SET NULL,
  data           JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at    TIMESTAMPTZ,
  received_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_events_email ON email_events(email_id);
CREATE INDEX IF NOT EXISTS email_events_received ON email_events(received_at DESC);
COMMENT ON TABLE email_events IS 'Resend webhook events (email.*), one row per delivery attempt id; data keeps the event fields without message bodies';

ALTER TABLE request_messages ADD COLUMN IF NOT EXISTS delivery JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE request_messages ADD COLUMN IF NOT EXISTS last_event TEXT;
COMMENT ON COLUMN request_messages.delivery IS 'Outgoing email story from Resend events: sent_at, delivered_at, opened_at, opens, clicked_at, clicks [{link, at}], bounced {type, message, at}, complained_at, delayed_at, failed {reason, at}, suppressed_at';
CREATE INDEX IF NOT EXISTS request_messages_provider_out ON request_messages(provider_id) WHERE provider_id IS NOT NULL AND direction = 'out';

ALTER TABLE request_events DROP CONSTRAINT IF EXISTS request_events_kind_check;
ALTER TABLE request_events ADD CONSTRAINT request_events_kind_check
  CHECK (kind IN ('received','note','status','assign','email_out','email_in','crm','email_event'));

-- a customer email that bounced or was marked as spam needs a person
INSERT INTO notification_rules(event_type, channel, roles, to_assigned) VALUES
  ('request.email_problem', 'in_app', ARRAY['super_admin','sales_agent'], true),
  ('request.email_problem', 'email',  ARRAY['super_admin'], true)
ON CONFLICT (event_type, channel) DO NOTHING;
