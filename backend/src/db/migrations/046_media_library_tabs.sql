-- Media library tabs, usage tags and scheduled orphan cleanup (owner 6.100).
-- An orphan may be explicitly retained by the owner (exempt from scheduled
-- deletion), and the owner is notified once before scheduled deletion.
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS retained_at TIMESTAMPTZ;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS retained_by TEXT;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS expiry_notified_at TIMESTAMPTZ;
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('media.orphan_expiring', 'email',  ARRAY['super_admin']),
  ('media.orphan_expiring', 'in_app', ARRAY['super_admin'])
ON CONFLICT (event_type, channel) DO NOTHING;
