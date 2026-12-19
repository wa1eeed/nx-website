-- Owner 6.89 (2026-12-19): professional executor switching. Each assistant
-- connection registers how it passes by the Hub (scheduled pass times, an
-- instant-start link, or cheap standby checks), so changing the pinned
-- executor sends the previous one to standby instead of wasting its credit,
-- and re-pinning it resumes work without rebuilding its scheduled task.
-- last_checkin_at / last_claim_at prove who actually showed up and claimed.
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS pass_method TEXT;
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS pass_times JSONB;
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS standby_times JSONB;
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS last_checkin_at TIMESTAMPTZ;
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS last_claim_at TIMESTAMPTZ;
-- Explicit STOP/START orders from the platform (owner refinement, 6.89): on
-- an executor change the previous executor is ordered to stop passing and
-- the new one to start on its stored schedule. Delivered at the next
-- check-in (or instantly through its trigger link) and acknowledged then;
-- the Hub cannot reach into the provider account to disable a task itself.
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS pending_order TEXT;
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS order_issued_at TIMESTAMPTZ;
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS order_acknowledged_at TIMESTAMPTZ;

-- Owner notice when the pinned executor changes (in-app only; the owner made
-- the change himself, this is the record with the resume instruction).
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('executor.changed', 'in_app', ARRAY['super_admin'])
ON CONFLICT (event_type, channel) DO NOTHING;
