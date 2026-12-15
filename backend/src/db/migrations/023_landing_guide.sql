-- Landing design guide (owner 6.56): the owner's binding rules for every landing page, edited in
-- /admin → Settings → Landing design guide and served to every AI client through MCP.
-- Append-only: every save (and every restore) is a new version; the newest row is the live guide.
CREATE TABLE IF NOT EXISTS landing_guide_versions (
  version        INTEGER PRIMARY KEY,
  content        JSONB NOT NULL,                 -- { intro, sections:[{ key, title, summary, rules:[{ id, level, text, on }] }] }
  note           TEXT,                           -- what changed, written by the editor
  restored_from  INTEGER,                        -- set when this version restores an older one (0 = built-in default)
  changes        JSONB NOT NULL DEFAULT '{}'::jsonb, -- summary vs the previous version: added / removed / edited rules
  created_by     TEXT NOT NULL,
  created_by_id  BIGINT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Which MCP identity read which guide version, and when. create_landing_page over MCP is refused
-- until the calling identity has read the current version (Settings → enforce).
CREATE TABLE IF NOT EXISTS landing_guide_reads (
  actor_key   TEXT PRIMARY KEY,                  -- e.g. api_token:12
  version     INTEGER NOT NULL,
  read_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
