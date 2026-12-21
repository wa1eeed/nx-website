-- Owner 6.137: per-rule admin notification detail level (summary | detailed).
ALTER TABLE notification_rules ADD COLUMN IF NOT EXISTS detail_level TEXT NOT NULL DEFAULT 'detailed'
  CHECK (detail_level IN ('summary', 'detailed'));
