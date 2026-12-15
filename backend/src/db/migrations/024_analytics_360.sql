-- Analytics 360 (owner 6.58, 2026-12-15): every site page view is recorded with its path, and
-- each visit keeps a coarse location (country, city) looked up from a LOCAL database at record
-- time. The IP address itself is never stored (only the salted hash that already existed).
ALTER TABLE visits ADD COLUMN IF NOT EXISTS country TEXT;
ALTER TABLE visits ADD COLUMN IF NOT EXISTS city TEXT;
CREATE INDEX IF NOT EXISTS visits_started ON visits(started_at);
CREATE INDEX IF NOT EXISTS tracking_events_visit ON tracking_events(visit_id, at);
