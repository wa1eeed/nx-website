-- M7: analytics events, outbound webhooks (integrations), consent-gated ad pixels
-- (Spec §18, §19, §32, §54).

-- form_start lets analytics show form abandonment (§19).
ALTER TABLE tracking_events DROP CONSTRAINT tracking_events_type_check;
ALTER TABLE tracking_events ADD CONSTRAINT tracking_events_type_check
  CHECK (type IN ('page_view','short_link_click','cta_click','scroll_depth','outbound_click','form_submit','whatsapp_click','form_start'));
CREATE INDEX tracking_events_type_at ON tracking_events(type, at);
CREATE INDEX visits_started ON visits(started_at);
CREATE INDEX hub_leads_created ON hub_leads(created_at);

-- Outbound webhooks (§18): signed POSTs to external systems (CRM, sheets, automation).
-- The secret is shown once at creation; only HTTPS public hosts are allowed.
CREATE TABLE webhook_endpoints (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  url         TEXT NOT NULL CHECK (url ~ '^https://'),
  secret      TEXT NOT NULL,
  events      TEXT[] NOT NULL,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_by  TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- event_id has no FK to domain_events: the outbox worker holds that row while handlers run.
CREATE TABLE webhook_deliveries (
  id             BIGSERIAL PRIMARY KEY,
  endpoint_id    BIGINT NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
  event_id       UUID NOT NULL,
  event_type     TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts       INT NOT NULL DEFAULT 0,
  response_code  INT,
  last_error     TEXT,
  sent_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (endpoint_id, event_id)
);
CREATE INDEX webhook_deliveries_endpoint ON webhook_deliveries(endpoint_id, created_at DESC);

-- Ad / analytics pixels (§19): empty until the owner adds IDs; they load only after the
-- visitor accepts the consent banner on landing pages (first-party tracking needs no consent banner).
INSERT INTO settings(key, value) VALUES
  ('hub_pixels', '{"ga4":"","gtm":"","meta":"","tiktok":"","snapchat":"","x":"","linkedin":""}')
ON CONFLICT (key) DO NOTHING;
