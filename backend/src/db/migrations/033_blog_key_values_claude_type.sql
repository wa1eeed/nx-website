-- Owner, 2026-12-18: blog assistant keys behave like Claude's blog row —
-- the value can be revealed (password-confirmed, audited) and replaced from
-- the edit row. New keys store the value sealed (core/secrets, same as
-- content_connections) beside the hash; keys issued before this have no
-- sealed value until the owner pastes the current value once.
ALTER TABLE blog_keys ADD COLUMN IF NOT EXISTS sealed_value TEXT;

-- The Hub MCP env key is Claude's connection: its type is 'claude', not
-- 'env', and it gets the same تعديل/إلغاء row actions as other connections.
UPDATE api_tokens SET client_type = 'claude' WHERE client_type = 'env';
UPDATE api_tokens SET name = 'Claude' WHERE client_type = 'claude' AND name = 'env MCP_TOKEN';
