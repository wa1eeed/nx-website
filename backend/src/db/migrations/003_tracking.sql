-- NX Tracking & Attribution engine (Spec §36, §39–§43, §52, §55; plan D-13, business rule 1).
-- Marketing attribution (where visits come from) and affiliate attribution (which
-- marketer owns the visitor for 90 days) are stored separately (§39).

-- ---------- affiliate identity (minimal; registration/portal arrive in M5) ----------
-- Internal id (affiliate_profiles.id) is separate from the public code (§36).
CREATE TABLE affiliate_profiles (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT UNIQUE REFERENCES users(id),
  display_name  TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending_approval'
                CHECK (status IN ('pending_verification','pending_approval','active','suspended','rejected','closed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Public codes. A changed code keeps resolving as an alias so published links and
-- past referrals survive (§36); `retired` codes no longer attribute.
CREATE TABLE affiliate_codes (
  id            BIGSERIAL PRIMARY KEY,
  profile_id    BIGINT NOT NULL REFERENCES affiliate_profiles(id),
  code          TEXT NOT NULL CHECK (code ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' AND length(code) BETWEEN 4 AND 24),
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','alias','retired')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX affiliate_codes_code ON affiliate_codes(upper(code));
CREATE UNIQUE INDEX affiliate_codes_one_active ON affiliate_codes(profile_id) WHERE status = 'active';

-- ---------- attribution policy, versioned (D-13: no retroactive change) ----------
CREATE TABLE attribution_policies (
  id            BIGSERIAL PRIMARY KEY,
  version       INT NOT NULL UNIQUE,
  model         TEXT NOT NULL DEFAULT 'first_valid_touch' CHECK (model IN ('first_valid_touch','last_touch')),
  window_days   INT NOT NULL CHECK (window_days BETWEEN 1 AND 365),
  is_current    BOOLEAN NOT NULL DEFAULT false,
  note          TEXT,
  created_by    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX attribution_policies_current ON attribution_policies(is_current) WHERE is_current;
INSERT INTO attribution_policies(version, model, window_days, is_current, note, created_by)
VALUES (1, 'first_valid_touch', 90, true, 'Spec §41/§42 default: First Valid Affiliate Touch, 90 days', 'system');

-- Admin-defined extra query parameters that may be recorded (§39 allowlist).
CREATE TABLE tracking_parameters (
  key           TEXT PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  description   TEXT,
  active        BOOLEAN NOT NULL DEFAULT true,
  created_by    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- tracking links & branded short links (§39 builder, §40 /go) ----------
CREATE TABLE tracking_links (
  id                BIGSERIAL PRIMARY KEY,
  code              TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Za-z0-9]{4,16}$'),
  name              TEXT NOT NULL,
  destination       TEXT NOT NULL CHECK (destination ~ '^/[^/]'),   -- site path only (no open redirect)
  page_id           BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  campaign_id       BIGINT REFERENCES campaigns(id) ON DELETE SET NULL,
  affiliate_code_id BIGINT REFERENCES affiliate_codes(id),
  params            JSONB NOT NULL DEFAULT '{}'::jsonb,           -- utm_* + allowlisted custom params
  channel           TEXT,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','archived')),
  expires_at        TIMESTAMPTZ,
  created_by        TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX tracking_links_page ON tracking_links(page_id);
CREATE INDEX tracking_links_aff ON tracking_links(affiliate_code_id);

-- Destination/param changes keep history; past clicks keep pointing at the link (§40).
CREATE TABLE tracking_link_history (
  id          BIGSERIAL PRIMARY KEY,
  link_id     BIGINT NOT NULL REFERENCES tracking_links(id),
  before      JSONB NOT NULL,
  after       JSONB NOT NULL,
  changed_by  TEXT,
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER tracking_link_history_append_only BEFORE UPDATE OR DELETE ON tracking_link_history
  FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

-- ---------- visitors, visits, events (first-party, no fingerprinting §41) ----------
CREATE TABLE visitors (
  id              UUID PRIMARY KEY,
  first_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_source    JSONB,      -- marketing first touch {utm_*, referrer_host, click ids}
  last_source     JSONB       -- marketing last non-direct touch
);

CREATE TABLE visits (
  id                BIGSERIAL PRIMARY KEY,
  visitor_id        UUID REFERENCES visitors(id),
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_activity_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  landing_path      TEXT,
  referrer_host     TEXT,
  utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, utm_content TEXT, utm_term TEXT, utm_id TEXT,
  click_ids         JSONB NOT NULL DEFAULT '{}'::jsonb,   -- gclid, fbclid, ttclid, msclkid, twclid, click_id, sub_id, tracking_id
  custom_params     JSONB NOT NULL DEFAULT '{}'::jsonb,
  link_id           BIGINT REFERENCES tracking_links(id),
  page_id           BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  is_bot            BOOLEAN NOT NULL DEFAULT false,
  ip_hash           TEXT,
  ua                TEXT
);
CREATE INDEX visits_visitor ON visits(visitor_id, last_activity_at DESC);
CREATE INDEX visits_link ON visits(link_id);
CREATE INDEX visits_page ON visits(page_id, started_at);

CREATE TABLE tracking_events (
  id          BIGSERIAL PRIMARY KEY,
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  type        TEXT NOT NULL CHECK (type IN ('page_view','short_link_click','cta_click','scroll_depth','outbound_click')),
  visitor_id  UUID REFERENCES visitors(id),
  visit_id    BIGINT REFERENCES visits(id),
  page_id     BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  link_id     BIGINT REFERENCES tracking_links(id),
  path        TEXT,
  data        JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_bot      BOOLEAN NOT NULL DEFAULT false,
  suspicious  BOOLEAN NOT NULL DEFAULT false,
  ip_hash     TEXT
);
CREATE INDEX tracking_events_page ON tracking_events(page_id, at);
CREATE INDEX tracking_events_link ON tracking_events(link_id, at);
CREATE INDEX tracking_events_ip ON tracking_events(ip_hash, at);

-- ---------- affiliate attribution (§41–§43) ----------
-- Click & attribution status: tracked | active | expired | invalid. At most one
-- active attribution per visitor (First Valid Touch). locked_at is set by the
-- lead lock (M4); a locked attribution never expires off its opportunity.
CREATE TABLE affiliate_attributions (
  id                BIGSERIAL PRIMARY KEY,
  visitor_id        UUID NOT NULL REFERENCES visitors(id),
  profile_id        BIGINT NOT NULL REFERENCES affiliate_profiles(id),
  code_id           BIGINT NOT NULL REFERENCES affiliate_codes(id),
  code_used         TEXT NOT NULL,
  policy_id         BIGINT NOT NULL REFERENCES attribution_policies(id),
  policy_version    INT NOT NULL,
  window_days       INT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('tracked','active','expired','invalid')),
  touched_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at        TIMESTAMPTZ NOT NULL,
  visit_id          BIGINT REFERENCES visits(id),
  link_id           BIGINT REFERENCES tracking_links(id),
  page_id           BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  locked_at         TIMESTAMPTZ,
  status_reason     TEXT,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX affiliate_attributions_one_active ON affiliate_attributions(visitor_id) WHERE status = 'active';
CREATE INDEX affiliate_attributions_profile ON affiliate_attributions(profile_id, touched_at DESC);
CREATE INDEX affiliate_attributions_expiry ON affiliate_attributions(expires_at) WHERE status = 'active';

-- Every affiliate/marketing touch, kept as evidence for disputes (§42 admin handling).
CREATE TABLE attribution_touchpoints (
  id              BIGSERIAL PRIMARY KEY,
  at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  visitor_id      UUID REFERENCES visitors(id),
  visit_id        BIGINT REFERENCES visits(id),
  code_raw        TEXT,
  profile_id      BIGINT REFERENCES affiliate_profiles(id),
  attribution_id  BIGINT REFERENCES affiliate_attributions(id),
  outcome         TEXT NOT NULL CHECK (outcome IN ('attributed','repeat','kept_existing','invalid','bot','suspicious','opted_out')),
  reason          TEXT,
  link_id         BIGINT REFERENCES tracking_links(id),
  page_id         BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  ip_hash         TEXT
);
CREATE INDEX attribution_touchpoints_visitor ON attribution_touchpoints(visitor_id, at);
CREATE INDEX attribution_touchpoints_profile ON attribution_touchpoints(profile_id, at);
CREATE TRIGGER attribution_touchpoints_append_only BEFORE UPDATE OR DELETE ON attribution_touchpoints
  FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

-- Tracking settings shown in /admin (thresholds for suspicious clicks).
INSERT INTO settings(key, value) VALUES
  ('hub_tracking', '{"session_minutes":30,"suspicious_clicks_per_hour":20,"visitor_cookie_days":180}')
ON CONFLICT (key) DO NOTHING;
