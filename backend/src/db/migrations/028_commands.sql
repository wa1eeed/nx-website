-- Commands page (owner 6.75, 2026-12-16): a person asks for one piece of work from /admin. A request is a
-- content run like any other (claimed by exactly one client, watched, reported), in its own stream
-- `command`, which has no schedule and may hold several waiting requests.
ALTER TABLE content_streams DROP CONSTRAINT IF EXISTS content_streams_key_check;
ALTER TABLE content_streams ADD CONSTRAINT content_streams_key_check CHECK (key IN ('blog', 'blog_social', 'social', 'command'));
INSERT INTO content_streams(key, enabled) VALUES ('command', true) ON CONFLICT DO NOTHING;

ALTER TABLE content_runs ADD COLUMN IF NOT EXISTS request JSONB;   -- { kind, text, channels, media, publish, publish_at, slug, by }
ALTER TABLE content_runs DROP CONSTRAINT IF EXISTS content_runs_status_check;
ALTER TABLE content_runs ADD CONSTRAINT content_runs_status_check CHECK (status IN ('queued', 'fired', 'claimed', 'done', 'skipped', 'failed', 'missed', 'cancelled'));
DROP INDEX IF EXISTS content_runs_one_open;
CREATE UNIQUE INDEX content_runs_one_open ON content_runs(stream) WHERE status IN ('queued', 'fired', 'claimed') AND stream <> 'command';

-- A free request is carried out with the permissions of the MCP agent, which are wider than an editor's.
-- So only the system manager may send one until the owner gives the permission to another role.
INSERT INTO permissions(key, description, is_financial) VALUES
  ('commands.send', 'Send Claude a free request from the Commands page (it works with the MCP agent permissions)', false)
ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions(role_key, permission_key) VALUES ('super_admin', 'commands.send') ON CONFLICT DO NOTHING;

INSERT INTO notification_rules(event_type, channel, roles) VALUES ('command.done', 'in_app', ARRAY['super_admin']) ON CONFLICT DO NOTHING;
