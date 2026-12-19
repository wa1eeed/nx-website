-- Media lifecycle (owner decision 6.99): a registered R2 file is active while a
-- live document references it, orphaned when nothing references it any more
-- (replaced during page development, or dropped before approval), and deleted
-- only by an explicit owner action that removes the R2 object. The registry
-- row is kept after deletion as the audit trail of what was removed.
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'active'
  CHECK (lifecycle_status IN ('active', 'orphaned', 'deleted'));
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS orphaned_at TIMESTAMPTZ;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS orphan_reason TEXT;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS deleted_by TEXT;
CREATE INDEX IF NOT EXISTS media_assets_lifecycle ON media_assets(lifecycle_status, created_at);
