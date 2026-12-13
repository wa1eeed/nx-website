-- Site pages (owner 6.28, roadmap D-22): the main site's own pages (home, services, solutions,
-- sectors, work, contact, legal) move under /admin step by step, editable through MCP with a
-- draft, a private preview, publishing and an append-only revision history. Landing (offer)
-- pages stay in their own module.

INSERT INTO permissions(key, description, is_financial) VALUES
  ('site.read',    'Read the main site pages, drafts and revisions', false),
  ('site.write',   'Import site pages and edit their drafts', false),
  ('site.publish', 'Publish site pages and restore earlier revisions', false)
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions(role_key, permission_key)
SELECT r, p FROM (VALUES
  ('super_admin', 'site.read'), ('super_admin', 'site.write'), ('super_admin', 'site.publish'),
  ('marketing_manager', 'site.read'), ('marketing_manager', 'site.write'), ('marketing_manager', 'site.publish'),
  ('marketing_editor', 'site.read'), ('marketing_editor', 'site.write'),
  -- D-23: the MCP identity manages everything except money
  ('ai_agent', 'site.read'), ('ai_agent', 'site.write'), ('ai_agent', 'site.publish')) v(r, p)
ON CONFLICT DO NOTHING;

-- The site's sections, in the order they appear in /admin.
CREATE TABLE site_sections (
  key       TEXT PRIMARY KEY,
  name_ar   TEXT NOT NULL,
  name_en   TEXT NOT NULL,
  position  INT  NOT NULL
);
INSERT INTO site_sections(key, name_ar, name_en, position) VALUES
  ('home',      'الصفحة الرئيسية',      'Home',                1),
  ('services',  'الخدمات',              'Services',            2),
  ('solutions', 'الحلول',               'Solutions',           3),
  ('sectors',   'القطاعات',             'Sectors',             4),
  ('work',      'أعمالنا',              'Work',                5),
  ('contact',   'تواصل معنا',           'Contact',             6),
  ('legal',     'السياسات والامتثال',   'Policies and compliance', 7);

-- One row per managed page. doc is the working copy (draft); live_doc is what visitors get.
CREATE TABLE site_pages (
  id            BIGSERIAL PRIMARY KEY,
  path          TEXT NOT NULL UNIQUE CHECK (path ~ '^/(ar|en)/([a-z0-9-]+/)*$'),
  lang          TEXT NOT NULL CHECK (lang IN ('ar', 'en')),
  section_key   TEXT NOT NULL REFERENCES site_sections(key),
  name          TEXT NOT NULL,
  doc           JSONB NOT NULL,
  version       INT NOT NULL DEFAULT 1,
  live_doc      JSONB,
  live_version  INT,
  published_at  TIMESTAMPTZ,
  published_by  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by    TEXT
);
CREATE INDEX site_pages_section ON site_pages(section_key, path);

-- Every saved version, append-only (restore copies an old version into the draft).
CREATE TABLE site_page_revisions (
  id          BIGSERIAL PRIMARY KEY,
  page_id     BIGINT NOT NULL REFERENCES site_pages(id),
  version     INT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('import', 'save', 'publish', 'restore')),
  doc         JSONB NOT NULL,
  note        TEXT,
  actor       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX site_page_revisions_page ON site_page_revisions(page_id, id DESC);
CREATE TRIGGER site_page_revisions_append_only BEFORE UPDATE OR DELETE ON site_page_revisions
  FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

-- Private preview links (hash only), like landing previews.
CREATE TABLE site_page_previews (
  token_hash  TEXT PRIMARY KEY,
  page_id     BIGINT NOT NULL REFERENCES site_pages(id),
  expires_at  TIMESTAMPTZ NOT NULL,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
