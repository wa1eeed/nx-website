-- Content engine (owner 6.74, 2026-12-16): the blog, blog-to-social sharing and the social channels are
-- managed from /admin (two pages) and from chat through MCP, over the same data. The Hub keeps the
-- instructions (versioned), the plan, the schedule, the approvals and the log; Claude only researches,
-- writes and designs when the Hub starts it; the blog app and Buffer publish.
-- Every stream starts switched OFF: nothing runs or publishes until a person turns it on.

INSERT INTO permissions(key, description, is_financial) VALUES
  ('content.read',    'Read the blog and social plan, schedule, instructions and run log', false),
  ('content.write',   'Plan, schedule and submit content, change stream timing, propose instructions', false),
  ('content.approve', 'Approve or return content that waits for review', false),
  ('content.manage',  'Edit the live instructions and the content connections (Claude, Buffer, blog)', false)
ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions(role_key, permission_key)
SELECT r, p FROM unnest(ARRAY['super_admin', 'marketing_manager']) r, unnest(ARRAY['content.read', 'content.write', 'content.approve', 'content.manage']) p ON CONFLICT DO NOTHING;
INSERT INTO role_permissions(role_key, permission_key)
SELECT 'marketing_editor', unnest(ARRAY['content.read', 'content.write']) ON CONFLICT DO NOTHING;
-- Claude submits content and may pass on the owner's approval from chat when the stream allows it
-- (content_streams.settings.chat_approval), never for content of a run that is still open.
INSERT INTO role_permissions(role_key, permission_key)
SELECT 'ai_agent', unnest(ARRAY['content.read', 'content.write', 'content.approve']) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS content_streams (
  key         TEXT PRIMARY KEY CHECK (key IN ('blog', 'blog_social', 'social')),
  enabled     BOOLEAN NOT NULL DEFAULT false,
  settings    JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled_at  TIMESTAMPTZ,
  updated_by  TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO content_streams(key) VALUES ('blog'), ('blog_social'), ('social') ON CONFLICT DO NOTHING;

-- Instructions: plain text, append-only versions. A proposal (from chat) waits in draft_* until a person
-- with content.manage makes it live. The text itself is never in the (public) repository.
CREATE TABLE IF NOT EXISTS content_guides (
  key          TEXT PRIMARY KEY,
  live_version INTEGER NOT NULL DEFAULT 0,
  draft_body   TEXT,
  draft_note   TEXT,
  draft_by     TEXT,
  draft_at     TIMESTAMPTZ
);
INSERT INTO content_guides(key) VALUES ('blog-guide'), ('blog-run'), ('blog-social-run'), ('social-playbook'), ('social-run') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS content_guide_versions (
  key           TEXT NOT NULL REFERENCES content_guides(key),
  version       INTEGER NOT NULL,
  body          TEXT NOT NULL,
  sha256        TEXT NOT NULL,
  note          TEXT,
  restored_from INTEGER,
  created_by    TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (key, version)
);

-- One row per execution. slot_key makes a scheduled time start at most once; claim lets exactly one
-- client (Claude or any other) work on it.
CREATE TABLE IF NOT EXISTS content_runs (
  id            BIGSERIAL PRIMARY KEY,
  stream        TEXT NOT NULL REFERENCES content_streams(key),
  origin        TEXT NOT NULL CHECK (origin IN ('schedule', 'manual', 'chat')),
  slot_key      TEXT,
  status        TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'fired', 'claimed', 'done', 'skipped', 'failed', 'missed')),
  due_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  alert_at      TIMESTAMPTZ NOT NULL,
  fire_attempts INTEGER NOT NULL DEFAULT 0,
  next_fire_at  TIMESTAMPTZ,
  fire_error    TEXT,
  session_url   TEXT,
  claim_hash    TEXT,
  claimed_by    TEXT,
  claimed_at    TIMESTAMPTZ,
  guide_reads   JSONB NOT NULL DEFAULT '{}'::jsonb,   -- { key: { version, parts: [1,2] } }
  report        TEXT,
  error         TEXT,
  created_by    TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at   TIMESTAMPTZ,
  UNIQUE (stream, slot_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS content_runs_one_open ON content_runs(stream) WHERE status IN ('queued', 'fired', 'claimed');
CREATE INDEX IF NOT EXISTS content_runs_recent ON content_runs(stream, id DESC);

-- The plan and the calendar: one row per article (both languages share the slug) and per social post.
CREATE TABLE IF NOT EXISTS content_items (
  id            BIGSERIAL PRIMARY KEY,
  stream        TEXT NOT NULL REFERENCES content_streams(key),
  kind          TEXT NOT NULL CHECK (kind IN ('article', 'post')),
  status        TEXT NOT NULL CHECK (status IN ('planned', 'in_progress', 'changes', 'review', 'approved', 'sending', 'scheduled', 'published', 'failed', 'cancelled')),
  title         TEXT NOT NULL DEFAULT '',
  planned_for   DATE,
  publish_at    TIMESTAMPTZ,
  slug          TEXT,                 -- article key; for a shared article, the article it promotes
  channel       TEXT,                 -- twitter | instagram | tiktok ... (Buffer service)
  text          TEXT,
  media         JSONB NOT NULL DEFAULT '[]'::jsonb,
  data          JSONB NOT NULL DEFAULT '{}'::jsonb,
  buffer_id     TEXT UNIQUE,
  external_url  TEXT,
  error         TEXT,
  note          TEXT,                 -- the reviewer's note when content is sent back
  origin        TEXT NOT NULL DEFAULT 'hub' CHECK (origin IN ('hub', 'import')),
  run_id        BIGINT REFERENCES content_runs(id),
  sending_at    TIMESTAMPTZ,
  approved_by   TEXT,
  approved_at   TIMESTAMPTZ,
  created_by    TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS content_items_article_slug ON content_items(slug) WHERE kind = 'article' AND slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS content_items_status ON content_items(stream, status);
CREATE INDEX IF NOT EXISTS content_items_when ON content_items(channel, publish_at) WHERE kind = 'post';

INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('content.problem', 'in_app', ARRAY['super_admin', 'marketing_manager']), ('content.problem', 'email', ARRAY['super_admin']),
  ('content.review',  'in_app', ARRAY['super_admin', 'marketing_manager']), ('content.review',  'email', ARRAY['super_admin'])
ON CONFLICT DO NOTHING;
