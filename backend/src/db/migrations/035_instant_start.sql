-- Owner, 2026-12-18 (decision 6.82): instant start is generic per assistant
-- connection, not Claude-only. Any provider that accepts an external trigger
-- (webhook/API call starting a session) can be linked on its MCP connection
-- row; the secret is sealed with core/secrets and never returned. The legacy
-- Claude link in content_connections keeps working as a fallback.
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS instant_url TEXT;
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS instant_secret TEXT;
