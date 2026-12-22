-- Owner 6.152: a main-site solution/sector/service page can be selected as an
-- offer. One row per language (the ar and en catalog pages are separate rows,
-- like landing pages). The card fields (service name, summary, image), the
-- commission percentage and the two visibility toggles (offers hub /landing/
-- and the marketer portal) live here; the page itself stays the site page.
CREATE TABLE site_offers (
  id              BIGSERIAL PRIMARY KEY,
  path            TEXT NOT NULL UNIQUE CHECK (path ~ '^/(ar|en)/[a-z0-9-]+(/[a-z0-9-]+)*/$'),
  lang            TEXT NOT NULL CHECK (lang IN ('ar','en')),
  section         TEXT NOT NULL CHECK (section IN ('solutions','sectors','services')),
  service_name    TEXT NOT NULL CHECK (length(btrim(service_name)) BETWEEN 1 AND 120),
  summary         TEXT CHECK (summary IS NULL OR length(summary) <= 400),
  image_url       TEXT CHECK (image_url IS NULL OR image_url ~ '^https://'),
  commission_rate NUMERIC(7,4) CHECK (commission_rate > 0 AND commission_rate <= 100),
  show_in_hub     BOOLEAN NOT NULL DEFAULT true,
  show_in_portal  BOOLEAN NOT NULL DEFAULT true,
  sort_order      INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by      TEXT
);
CREATE INDEX site_offers_hub ON site_offers(lang, sort_order DESC, updated_at DESC) WHERE show_in_hub;
CREATE INDEX site_offers_portal ON site_offers(lang, sort_order DESC, updated_at DESC) WHERE show_in_portal;

-- The offer's commission percentage is a real commission rule scoped to the
-- offer (synced by the site-offers service), so the existing commission
-- engine (findRule -> processConfirmed) computes it with no parallel path.
ALTER TABLE commission_rules ADD COLUMN IF NOT EXISTS site_offer_id BIGINT REFERENCES site_offers(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS commission_rules_site_offer ON commission_rules(site_offer_id) WHERE site_offer_id IS NOT NULL;

-- Attribution, touchpoints, referrals and tracked links remember which site
-- offer brought the visitor, exactly as page_id does for landing pages.
ALTER TABLE affiliate_attributions ADD COLUMN IF NOT EXISTS site_offer_id BIGINT REFERENCES site_offers(id) ON DELETE SET NULL;
-- Touchpoints are append-only, so no FK there: the id stays as history even
-- if the offer row is later deleted (an FK SET NULL would need an UPDATE).
ALTER TABLE attribution_touchpoints ADD COLUMN IF NOT EXISTS site_offer_id BIGINT;
ALTER TABLE referrals ADD COLUMN IF NOT EXISTS site_offer_id BIGINT REFERENCES site_offers(id) ON DELETE SET NULL;
ALTER TABLE tracking_links ADD COLUMN IF NOT EXISTS site_offer_id BIGINT REFERENCES site_offers(id) ON DELETE SET NULL;
