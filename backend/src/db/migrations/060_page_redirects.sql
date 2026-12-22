-- Owner 6.155: optional 301 alternative at archive/delete for every page
-- (landing, site solutions/sectors/services, blog), else 410. One registry
-- row per removed path; it outlives the page row itself, so a permanently
-- deleted page keeps answering 301 (to the chosen internal alternative) or
-- 410 (to_path NULL) instead of falling back to a bare 404.
CREATE TABLE page_redirects (
  from_path  TEXT PRIMARY KEY CHECK (from_path ~ '^/\S*$' AND from_path !~ '//'),
  to_path    TEXT CHECK (to_path IS NULL OR (to_path ~ '^/\S*$' AND to_path !~ '//' AND to_path <> from_path)),
  kind       TEXT NOT NULL CHECK (kind IN ('landing','site','blog')),
  reason     TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Permanent site-page deletion (owner-only, like landing 6.151) must be able
-- to remove the imported record with its revisions/previews. Direct edits of
-- revision history stay forbidden; only the cascade from deleting the page
-- itself passes (same pattern as landing revisions, migration 002).
ALTER TABLE site_page_revisions DROP CONSTRAINT site_page_revisions_page_id_fkey;
ALTER TABLE site_page_revisions ADD CONSTRAINT site_page_revisions_page_id_fkey
  FOREIGN KEY (page_id) REFERENCES site_pages(id) ON DELETE CASCADE;
ALTER TABLE site_page_previews DROP CONSTRAINT site_page_previews_page_id_fkey;
ALTER TABLE site_page_previews ADD CONSTRAINT site_page_previews_page_id_fkey
  FOREIGN KEY (page_id) REFERENCES site_pages(id) ON DELETE CASCADE;
DROP TRIGGER site_page_revisions_append_only ON site_page_revisions;
CREATE TRIGGER site_page_revisions_append_only BEFORE UPDATE OR DELETE ON site_page_revisions
  FOR EACH ROW WHEN (pg_trigger_depth() < 1) EXECUTE FUNCTION hub_forbid_mutation();
