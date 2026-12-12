-- NX Campaign Engine — landing pages, campaigns, knowledge base, media, quality gate
-- (Spec §04–§09, §14–§16, §21, §23, §25, §38, §57 Marketing).

CREATE TABLE landing_categories (
  id              BIGSERIAL PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar         TEXT NOT NULL,
  name_en         TEXT NOT NULL,
  description_ar  TEXT,
  description_en  TEXT,
  sort            INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Hub page copy per language (hero, intro, SEO). One row per language.
CREATE TABLE landing_hub (
  lang        TEXT PRIMARY KEY CHECK (lang IN ('ar','en')),
  content     JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by  TEXT
);

CREATE TABLE campaigns (
  id           BIGSERIAL PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         TEXT NOT NULL,
  objective    TEXT,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','ended')),
  starts_at    TIMESTAMPTZ,
  ends_at      TIMESTAMPTZ,
  strategy     JSONB NOT NULL DEFAULT '{}'::jsonb,
  cost_amount  NUMERIC(14,2),                      -- for ROI when known (§54)
  currency     TEXT NOT NULL DEFAULT 'SAR',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE landing_pages (
  id                     BIGSERIAL PRIMARY KEY,
  slug                   TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 80),
  lang                   TEXT NOT NULL CHECK (lang IN ('ar','en')),
  translation_group      UUID NOT NULL DEFAULT gen_random_uuid(),
  page_type              TEXT NOT NULL,
  internal_name          TEXT NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'draft'
                         CHECK (status IN ('draft','scheduled','published','archived','expired')),
  visibility             TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','unlisted')),
  indexable              BOOLEAN NOT NULL DEFAULT true,
  featured               BOOLEAN NOT NULL DEFAULT false,
  featured_rank          INT,
  priority               INT NOT NULL DEFAULT 0,
  category_id            BIGINT REFERENCES landing_categories(id) ON DELETE SET NULL,
  -- working copy (the draft). The live page renders from published_snapshot.
  doc                    JSONB NOT NULL,
  published_snapshot     JSONB,
  published_revision_no  INT,
  scheduled_revision_no  INT,                -- revision that goes live at publish_at
  version                INT NOT NULL DEFAULT 1,   -- optimistic concurrency
  publish_at             TIMESTAMPTZ,
  published_at           TIMESTAMPTZ,
  first_published_at     TIMESTAMPTZ,
  expires_at             TIMESTAMPTZ,
  expiry_behavior        TEXT NOT NULL DEFAULT 'unlist_and_notice'
                         CHECK (expiry_behavior IN ('unlist_and_notice','redirect','archive')),
  expiry_redirect        TEXT,
  created_by             TEXT,
  updated_by             TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX landing_pages_hub ON landing_pages(status, visibility, lang, featured, priority DESC, published_at DESC);
CREATE INDEX landing_pages_group ON landing_pages(translation_group);
CREATE INDEX landing_pages_due ON landing_pages(publish_at) WHERE status = 'scheduled';

CREATE TABLE landing_page_revisions (
  id          BIGSERIAL PRIMARY KEY,
  page_id     BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  rev_no      INT NOT NULL,
  reason      TEXT NOT NULL CHECK (reason IN ('create','save','publish','rollback','duplicate','restore')),
  snapshot    JSONB NOT NULL,
  note        TEXT,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (page_id, rev_no)
);
CREATE TRIGGER landing_page_revisions_append_only BEFORE UPDATE OR DELETE ON landing_page_revisions
  FOR EACH ROW WHEN (pg_trigger_depth() < 1) EXECUTE FUNCTION hub_forbid_mutation();

-- Old slugs keep working after a rename (Spec §14 redirect management).
CREATE TABLE landing_redirects (
  from_slug   TEXT PRIMARY KEY,
  page_id     BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE landing_preview_tokens (
  token_hash  TEXT PRIMARY KEY,
  page_id     BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  created_by  TEXT,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Landing page ↔ campaign ↔ product are many-to-many (Spec §38).
CREATE TABLE campaign_pages (
  campaign_id  BIGINT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  page_id      BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  PRIMARY KEY (campaign_id, page_id)
);
CREATE TABLE campaign_products (
  campaign_id  BIGINT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  product_id   INT NOT NULL REFERENCES products(id),
  PRIMARY KEY (campaign_id, product_id)
);
CREATE TABLE landing_page_products (
  page_id     BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  product_id  INT NOT NULL REFERENCES products(id),
  PRIMARY KEY (page_id, product_id)
);

-- Approved marketing knowledge (Spec §23). Only 'approved' entries may back claims on a page.
CREATE TABLE knowledge_entries (
  id           BIGSERIAL PRIMARY KEY,
  key          TEXT NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'),
  kind         TEXT NOT NULL CHECK (kind IN (
                 'company_profile','brand_guidelines','product','service','feature','pricing','offer',
                 'integration','industry','persona','claim','testimonial','case_study','statistic',
                 'certification','customer_logo','faq','contact','media_asset')),
  lang         TEXT CHECK (lang IN ('ar','en')),   -- NULL = language-neutral
  title        TEXT NOT NULL,
  body         TEXT,
  data         JSONB NOT NULL DEFAULT '{}'::jsonb,
  status       TEXT NOT NULL DEFAULT 'needs_confirmation'
               CHECK (status IN ('approved','needs_confirmation','retired')),
  source       TEXT,
  approved_by  TEXT,
  approved_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX knowledge_entries_kind ON knowledge_entries(kind, status);

CREATE TABLE media_assets (
  id          BIGSERIAL PRIMARY KEY,
  url         TEXT NOT NULL UNIQUE,
  kind        TEXT NOT NULL CHECK (kind IN ('image','video','document')),
  alt_ar      TEXT,
  alt_en      TEXT,
  width       INT,
  height      INT,
  bytes       BIGINT,
  source      TEXT,
  approved    BOOLEAN NOT NULL DEFAULT false,
  page_id     BIGINT REFERENCES landing_pages(id) ON DELETE SET NULL,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Quality gate (Spec §25): programmatic checks and AI editorial review are stored separately.
CREATE TABLE landing_quality_reviews (
  id            BIGSERIAL PRIMARY KEY,
  page_id       BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  doc_hash      TEXT NOT NULL,                  -- review applies to this exact working copy
  scores        JSONB NOT NULL,                 -- {offer:..,hook:..,...}
  total         INT NOT NULL CHECK (total BETWEEN 0 AND 100),
  critical_issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  improvements  JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
  reviewer      TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX landing_quality_reviews_page ON landing_quality_reviews(page_id, created_at DESC);

INSERT INTO landing_hub(lang, content) VALUES
 ('ar', '{"eyebrow":"حلول NX","title":"حلول تقنية جاهزة لتسريع أعمال شركتك","intro":"اكتشف منتجات NX Solutions وخدماتها وعروضها المصممة للشركات في السوق السعودي، واختر الحل الذي يناسب قطاعك وهدفك.","seo_title":"حلول وعروض NX Solutions للشركات","seo_description":"صفحات منتجات وخدمات وعروض NX Solutions للشركات في السعودية: أنظمة الأعمال، التجارة، اللوجستيات، التقنية المالية والمزيد.","per_page":12}'),
 ('en', '{"eyebrow":"NX Solutions","title":"Ready technology solutions that move your business faster","intro":"Explore NX Solutions products, services and offers built for companies in Saudi Arabia, and pick the one that fits your sector and goal.","seo_title":"NX Solutions products, services and offers","seo_description":"Product, service and offer pages from NX Solutions for companies in Saudi Arabia: business systems, commerce, logistics, fintech and more.","per_page":12}');
