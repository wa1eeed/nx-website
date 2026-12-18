-- Owner 6.85 (2026-12-18): daily database backup from inside the Hub container
-- (pg_dump, custom compressed format) to a private R2 bucket, keep last 14 by
-- default. One row per attempt, success or failure; a failure is never hidden.
-- Settings live in the shared settings table under key 'backup'.
CREATE TABLE IF NOT EXISTS db_backups (
  id          BIGSERIAL PRIMARY KEY,
  status      TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed', 'pruned')),
  trigger     TEXT NOT NULL CHECK (trigger IN ('scheduled', 'manual')),
  bucket      TEXT,
  object_key  TEXT,
  bytes       BIGINT,
  sha256      TEXT,
  error       TEXT,
  created_by  TEXT,
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS db_backups_started_idx ON db_backups (started_at DESC);
CREATE INDEX IF NOT EXISTS db_backups_status_idx ON db_backups (status, started_at DESC);

INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('backup.problem', 'in_app', ARRAY['super_admin']),
  ('backup.problem', 'email', ARRAY['super_admin'])
ON CONFLICT (event_type, channel) DO NOTHING;
