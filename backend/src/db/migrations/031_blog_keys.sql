-- Owner instruction 6.80 (2026-12-18): per-assistant keys for the blog MCP
-- connector, like the Hub MCP connections (6.79). The blog app's own env
-- MCP_TOKEN (Claude's key, also sealed in the Hub) is untouched and keeps
-- working directly; these extra keys are stored hashed in the Hub and the
-- blog verifies them through the Hub, so each assistant (فارس, ChatGPT, ...)
-- can be named, expired and revoked independently.
CREATE TABLE IF NOT EXISTS blog_keys (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  client_type TEXT NOT NULL DEFAULT 'custom',
  token_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS blog_keys_client_type ON blog_keys(client_type);
