-- Landing page drafts written by Claude through the Claude API from /admin (the same
-- tools, permissions and quality gate as the MCP server). Pages are always left as drafts.
CREATE TABLE ai_jobs (
  id          BIGSERIAL PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('landing_draft','landing_improve')),
  status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  input       JSONB NOT NULL,
  model       TEXT NOT NULL,
  page_id     BIGINT REFERENCES landing_pages(id),
  steps       JSONB NOT NULL DEFAULT '[]',
  summary     TEXT,
  error       TEXT,
  usage       JSONB NOT NULL DEFAULT '{}',
  created_by  TEXT NOT NULL,
  user_id     BIGINT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX ai_jobs_recent ON ai_jobs(created_at DESC);
