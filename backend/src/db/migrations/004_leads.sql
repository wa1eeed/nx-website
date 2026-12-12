-- NX Forms, Leads, CRM base, WhatsApp references, referrals, notifications
-- (Spec §43–§46, §51, §53; plan business rule 2 "lead attribution lock").

-- ---------- dynamic forms (§45) ----------
CREATE TABLE forms (
  id          BIGSERIAL PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        TEXT NOT NULL,
  lang        TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en')),
  fields      JSONB NOT NULL DEFAULT '[]'::jsonb,
  settings    JSONB NOT NULL DEFAULT '{}'::jsonb,   -- submit_label, success_message, thank_you_path, interest, notify_emails
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  version     INT NOT NULL DEFAULT 1,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- customers & opportunities (foundation only, §44) ----------
CREATE TABLE customers (
  id            BIGSERIAL PRIMARY KEY,
  kind          TEXT NOT NULL DEFAULT 'person' CHECK (kind IN ('person','company')),
  name          TEXT NOT NULL,
  company_name  TEXT,
  email         TEXT,
  phone         TEXT,
  created_by    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX customers_email ON customers(lower(email));
CREATE INDEX customers_phone ON customers(phone);

-- ---------- leads (§44) ----------
-- Named hub_leads: the legacy NX Partners `leads` table stays until its retirement (M8, needs owner approval).
CREATE TABLE hub_leads (
  id                 BIGSERIAL PRIMARY KEY,
  ref_code           TEXT NOT NULL UNIQUE,                 -- NX-L-XXXXXX, safe to say on the phone
  source             TEXT NOT NULL CHECK (source IN ('form','whatsapp','phone','email','manual')),
  status             TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','qualified','unqualified','converted','lost','spam')),
  name               TEXT,
  email              TEXT,
  phone              TEXT,
  company            TEXT,
  interest           TEXT,                                 -- requested product / service
  message            TEXT,
  customer_id        BIGINT REFERENCES customers(id),
  page_id            BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  campaign_id        BIGINT REFERENCES campaigns(id) ON DELETE SET NULL,
  link_id            BIGINT REFERENCES tracking_links(id),
  visitor_id         UUID REFERENCES visitors(id),
  visit_id           BIGINT REFERENCES visits(id),
  first_touch        JSONB,
  last_touch         JSONB,
  affiliate_profile_id BIGINT REFERENCES affiliate_profiles(id),
  attribution_id     BIGINT REFERENCES affiliate_attributions(id),
  assigned_to        BIGINT REFERENCES users(id),
  duplicate_of       BIGINT REFERENCES hub_leads(id),
  created_by         TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX hub_leads_status ON hub_leads(status, created_at DESC);
CREATE INDEX hub_leads_email ON hub_leads(lower(email));
CREATE INDEX hub_leads_phone ON hub_leads(phone);
CREATE INDEX hub_leads_profile ON hub_leads(affiliate_profile_id);

CREATE TABLE lead_activities (
  id          BIGSERIAL PRIMARY KEY,
  lead_id     BIGINT NOT NULL REFERENCES hub_leads(id),
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_label TEXT,
  kind        TEXT NOT NULL,           -- created | note | status | assign | duplicate | customer | opportunity | referral | whatsapp
  body        TEXT,
  data        JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX lead_activities_lead ON lead_activities(lead_id, at);
CREATE TRIGGER lead_activities_append_only BEFORE UPDATE OR DELETE ON lead_activities
  FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

CREATE TABLE form_submissions (
  id            BIGSERIAL PRIMARY KEY,
  form_id       BIGINT NOT NULL REFERENCES forms(id),
  form_version  INT NOT NULL,
  page_id       BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  visitor_id    UUID REFERENCES visitors(id),
  visit_id      BIGINT REFERENCES visits(id),
  data          JSONB NOT NULL,
  consent       JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_spam       BOOLEAN NOT NULL DEFAULT false,
  spam_reason   TEXT,
  lead_id       BIGINT REFERENCES hub_leads(id),
  ip_hash       TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX form_submissions_form ON form_submissions(form_id, created_at DESC);
CREATE INDEX form_submissions_ip ON form_submissions(ip_hash, created_at);

CREATE TABLE opportunities (
  id           BIGSERIAL PRIMARY KEY,
  customer_id  BIGINT NOT NULL REFERENCES customers(id),
  lead_id      BIGINT REFERENCES hub_leads(id),
  title        TEXT NOT NULL,
  interest     TEXT,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','won','lost')),
  created_by   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- referrals (§42 rules 8–10, §43 referral status) ----------
-- Created when a confirmed contact happens inside a valid attribution window
-- (lead lock). One referral per lead; at most one per opportunity.
CREATE TABLE referrals (
  id               BIGSERIAL PRIMARY KEY,
  profile_id       BIGINT NOT NULL REFERENCES affiliate_profiles(id),
  attribution_id   BIGINT NOT NULL REFERENCES affiliate_attributions(id),
  lead_id          BIGINT NOT NULL UNIQUE REFERENCES hub_leads(id),
  customer_id      BIGINT REFERENCES customers(id),
  opportunity_id   BIGINT UNIQUE REFERENCES opportunities(id),
  policy_version   INT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'interested_lead'
                   CHECK (status IN ('interested_lead','under_review','qualified','in_progress','awaiting_payment','successful','rejected','cancelled','reversed')),
  status_reason    TEXT,
  locked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX referrals_profile ON referrals(profile_id, created_at DESC);

-- ---------- interaction references (§46: WhatsApp / phone / email) ----------
CREATE TABLE interaction_refs (
  id              BIGSERIAL PRIMARY KEY,
  code            TEXT NOT NULL UNIQUE,                 -- NX-WA-XXXXXX
  channel         TEXT NOT NULL CHECK (channel IN ('whatsapp','phone','email')),
  visitor_id      UUID REFERENCES visitors(id),
  visit_id        BIGINT REFERENCES visits(id),
  page_id         BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  attribution_id  BIGINT REFERENCES affiliate_attributions(id),
  profile_id      BIGINT REFERENCES affiliate_profiles(id),
  lead_id         BIGINT REFERENCES hub_leads(id),
  linked_by       TEXT,
  linked_at       TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- notifications (§51) ----------
CREATE TABLE notification_rules (
  id          BIGSERIAL PRIMARY KEY,
  event_type  TEXT NOT NULL,
  channel     TEXT NOT NULL CHECK (channel IN ('in_app','email')),
  roles       TEXT[] NOT NULL DEFAULT '{}',
  emails      TEXT[] NOT NULL DEFAULT '{}',
  to_assigned BOOLEAN NOT NULL DEFAULT false,
  active      BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (event_type, channel)
);
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('lead.created', 'in_app', ARRAY['super_admin','marketing_manager','sales_agent']),
  ('lead.created', 'email',  ARRAY['super_admin','sales_agent']),
  ('referral.registered', 'in_app', ARRAY['super_admin','marketing_manager']);

CREATE TABLE notifications (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  type        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT,
  link        TEXT,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications(user_id, read_at, created_at DESC);

CREATE TABLE notification_deliveries (
  id          BIGSERIAL PRIMARY KEY,
  event_id    UUID NOT NULL,      -- domain_events.id (no FK: the outbox worker holds the event row locked while handlers run)
  rule_id     BIGINT REFERENCES notification_rules(id),
  channel     TEXT NOT NULL,
  recipient   TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','skipped')),
  attempts    INT NOT NULL DEFAULT 0,
  last_error  TEXT,
  sent_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, rule_id, recipient)
);

-- ---------- tracking events gain conversion types (§39 event list) ----------
ALTER TABLE tracking_events DROP CONSTRAINT tracking_events_type_check;
ALTER TABLE tracking_events ADD CONSTRAINT tracking_events_type_check
  CHECK (type IN ('page_view','short_link_click','cta_click','scroll_depth','outbound_click','form_submit','whatsapp_click'));
CREATE INDEX interaction_refs_visitor ON interaction_refs(visitor_id, created_at DESC);
CREATE INDEX referrals_customer ON referrals(customer_id);

-- Lead intake settings shown in /admin (anti-spam thresholds, duplicate window).
INSERT INTO settings(key, value) VALUES
  ('hub_leads', '{"max_submissions_per_10min":5,"min_fill_ms":2500,"duplicate_window_days":30,"whatsapp_ref_days":30}')
ON CONFLICT (key) DO NOTHING;
