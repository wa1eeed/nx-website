-- Email center (owner 6.55): emails to one customer, a segment or everyone, in the branded
-- customer template, each tracked through every Resend event like request replies.
CREATE TABLE IF NOT EXISTS email_campaigns (
  id           BIGSERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  subject      TEXT NOT NULL,
  body_text    TEXT NOT NULL,
  lang         TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en')),
  kind         TEXT NOT NULL CHECK (kind IN ('single','segment','all')),
  audience     JSONB NOT NULL DEFAULT '{}'::jsonb,   -- filters used (status, source, form, converted, from, to) or lead id
  cta          JSONB,                                -- optional button {label, url}
  status       TEXT NOT NULL DEFAULT 'sending' CHECK (status IN ('sending','sent','failed')),
  recipients   INTEGER NOT NULL DEFAULT 0,
  created_by   TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS outbound_emails (
  id           BIGSERIAL PRIMARY KEY,
  campaign_id  BIGINT REFERENCES email_campaigns(id),
  lead_id      BIGINT REFERENCES hub_leads(id),
  to_addr      TEXT NOT NULL,
  to_name      TEXT,
  subject      TEXT NOT NULL,
  body_text    TEXT NOT NULL,
  lang         TEXT NOT NULL DEFAULT 'ar',
  provider_id  TEXT,
  status       TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','skipped')),
  error        TEXT,
  delivery     JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_event   TEXT,
  sent_by      TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS outbound_emails_provider ON outbound_emails(provider_id) WHERE provider_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS outbound_emails_campaign ON outbound_emails(campaign_id);
CREATE INDEX IF NOT EXISTS outbound_emails_lead ON outbound_emails(lead_id, created_at DESC);

-- unsubscribe from team emails (link in every campaign email); request replies still go out
ALTER TABLE hub_leads ADD COLUMN IF NOT EXISTS email_opt_out_at TIMESTAMPTZ;
ALTER TABLE email_events ADD COLUMN IF NOT EXISTS outbound_id BIGINT;
